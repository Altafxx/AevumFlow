import { createHash, randomBytes } from "crypto"
import { hash } from "bcrypt"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"
import { appBaseUrl, renderEmail } from "@/lib/email-template"

const log = createLogger("password-reset")
import { normalizeEmail } from "@/lib/email-verification"
import { passwordChangeSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { mailDeliveryAvailable, sendMail } from "@/lib/smtp"

const RESET_TTL_MS = 60 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const RESET_PREFIX = "password-reset:"

function identifierFor(userId: string) {
    return `${RESET_PREFIX}${userId}`
}

function hashToken(raw: string) {
    return createHash("sha256").update(raw).digest("hex")
}

function isRawToken(raw: string) {
    return /^[a-f0-9]{64}$/.test(raw)
}

function resetMessage(rawToken: string) {
    return renderEmail({
        preheader: "Use this link to choose a new AevumFlow password.",
        heading: "Choose a new password",
        paragraphs: [["Someone asked to reset the password for your AevumFlow account. Use the button below to choose a new one."]],
        action: { label: "Choose new password", url: `${appBaseUrl()}/reset-password?token=${rawToken}` },
        expires: "Expires in 1 hour",
        note: "If you didn't ask for this, ignore this email. Your password stays the same.",
        reason: "You're getting this because a password reset was requested for this address.",
    })
}

/** Returns whether password reset emails can be sent (SMTP enabled and configured). */
export async function passwordResetAvailable() {
    return mailDeliveryAvailable()
}

/**
 * Sends a one-time 1-hour password reset link if the email belongs to an account and passes the 60-second resend cooldown.
 * Always returns `{ ok: true }` for unknown emails or delivery failures so account existence is not revealed.
 */
export async function requestPasswordReset(email: string): Promise<{ error: string } | { ok: true }> {
    const { t } = await getServerTranslations()
    if (!await passwordResetAvailable()) {
        return { error: t("server.passwordReset.unavailable") }
    }

    const normalized = normalizeEmail(email)
    if (!normalized) return { error: t("server.common.enterValidEmail") }

    const user = await db.user.findUnique({
        where: { email: normalized },
        select: { id: true, email: true },
    })
    if (!user?.email) return { ok: true }

    const identifier = identifierFor(user.id)
    const existing = await db.verificationToken.findFirst({
        where: { identifier },
        orderBy: { expires: "desc" },
    })
    if (existing && existing.expires.getTime() - Date.now() > RESET_TTL_MS - RESEND_COOLDOWN_MS) {
        return { ok: true }
    }

    const rawToken = randomBytes(32).toString("hex")
    const hashed = hashToken(rawToken)
    const expires = new Date(Date.now() + RESET_TTL_MS)
    await db.verificationToken.create({
        data: { identifier, token: hashed, expires },
    })

    const message = resetMessage(rawToken)
    try {
        await sendMail({
            to: user.email,
            subject: "Reset your AevumFlow password",
            text: message.text,
            html: message.html,
        })
    } catch (error) {
        await db.verificationToken.delete({ where: { token: hashed } }).catch(() => undefined)
        log.error("Password reset email failed", { err: error })
        return { ok: true }
    }

    await db.verificationToken.deleteMany({
        where: { identifier, token: { not: hashed } },
    })
    await recordAuditLog({ scope: AuditScope.USER, action: "auth.password_reset_request", actorId: user.id })
    return { ok: true }
}

/** Checks whether a raw password-reset token is valid or expired without consuming it. */
export async function previewPasswordResetToken(raw: string) {
    if (!isRawToken(raw)) return "invalid" as const

    const row = await db.verificationToken.findUnique({
        where: { token: hashToken(raw) },
    })
    if (!row || !row.identifier.startsWith(RESET_PREFIX)) return "invalid" as const
    if (row.expires.getTime() < Date.now()) return "expired" as const
    return "valid" as const
}

/**
 * Validates the new password and atomically consumes the reset token, updates the user's password hash,
 * clears any pending password reset tokens, account-change challenges, and the account's sign-in lockout, and signs out every session.
 */
export async function resetPasswordWithToken(raw: string, password: string, confirmation: string) {
    const { t, locale } = await getServerTranslations()
    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
    if (!parsed.success) return { error: zodError(parsed.error, locale) }
    if (!isRawToken(raw)) return { error: t("server.passwordReset.invalidLink") }

    const hashedToken = hashToken(raw)
    const hashedPassword = await hash(parsed.data.password, 12)

    try {
        const result = await db.$transaction(async (tx) => {
            const row = await tx.verificationToken.findUnique({
                where: { token: hashedToken },
            })
            if (!row || !row.identifier.startsWith(RESET_PREFIX)) {
                return { error: t("server.passwordReset.invalidLink") }
            }
            if (row.expires.getTime() < Date.now()) {
                await tx.verificationToken.delete({ where: { token: hashedToken } })
                return { error: t("server.passwordReset.expiredLink") }
            }

            const userId = row.identifier.slice(RESET_PREFIX.length)
            const user = await tx.user.findUnique({
                where: { id: userId },
                select: { id: true },
            })
            if (!user) {
                await tx.verificationToken.delete({ where: { token: hashedToken } })
                return { error: t("server.passwordReset.invalidLink") }
            }

            await tx.user.update({
                where: { id: user.id },
                data: { hashedPassword },
            })
            await tx.verificationToken.deleteMany({
                where: { identifier: row.identifier },
            })
            await tx.accountChangeChallenge.deleteMany({
                where: { userId: user.id, purpose: { in: ["password", "password-unlocked"] } },
            })
            await tx.loginThrottle.deleteMany({ where: { key: `user:${user.id}` } })
            await tx.userSession.updateMany({
                where: { userId: user.id, revokedAt: null },
                data: { revokedAt: new Date() },
            })
            return { ok: true as const, userId: user.id }
        })
        if (!("ok" in result)) return result
        await recordAuditLog({ scope: AuditScope.USER, action: "auth.password_reset", actorId: result.userId })
        return { ok: true as const }
    } catch (error) {
        log.error("Password reset failed", { err: error })
        return { error: t("server.passwordReset.failed") }
    }
}
