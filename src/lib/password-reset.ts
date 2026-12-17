import { createHash, randomBytes } from "crypto"
import { hash } from "bcrypt"
import { db } from "@/lib/db-client"
import { normalizeEmail } from "@/lib/email-verification"
import { passwordChangeSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { sendMail, smtpConfigurationError } from "@/lib/smtp"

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

function appBaseUrl() {
    return (process.env.NEXTAUTH_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "")
}

function escapeHtml(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
}

function resetMessage(rawToken: string) {
    const link = `${appBaseUrl()}/reset-password?token=${rawToken}`
    const text = [
        "Use this link to choose a new AevumFlow password.",
        "",
        link,
        "",
        "This link expires in 1 hour. If you did not ask for it, you can ignore this email.",
    ].join("\n")
    const safeLink = escapeHtml(link)
    const html = [
        "<p>Use this link to choose a new AevumFlow password.</p>",
        `<p><a href="${safeLink}">Reset password</a></p>`,
        `<p>Or copy this link into your browser:<br>${safeLink}</p>`,
        "<p>This link expires in 1 hour. If you did not ask for it, you can ignore this email.</p>",
    ].join("")
    return { text, html }
}

export async function passwordResetAvailable() {
    return (await smtpConfigurationError()) === null
}

export async function requestPasswordReset(email: string): Promise<{ error: string } | { ok: true }> {
    if (!await passwordResetAvailable()) {
        return { error: "Password reset needs email delivery to be configured." }
    }

    const normalized = normalizeEmail(email)
    if (!normalized) return { error: "Enter a valid email" }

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
        console.error("password reset email failed:", error instanceof Error ? error.message : error)
        return { ok: true }
    }

    await db.verificationToken.deleteMany({
        where: { identifier, token: { not: hashed } },
    })
    return { ok: true }
}

export async function previewPasswordResetToken(raw: string) {
    if (!isRawToken(raw)) return "invalid" as const

    const row = await db.verificationToken.findUnique({
        where: { token: hashToken(raw) },
    })
    if (!row || !row.identifier.startsWith(RESET_PREFIX)) return "invalid" as const
    if (row.expires.getTime() < Date.now()) return "expired" as const
    return "valid" as const
}

export async function resetPasswordWithToken(raw: string, password: string, confirmation: string) {
    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
    if (!parsed.success) return { error: zodError(parsed.error) }
    if (!isRawToken(raw)) return { error: "This reset link is invalid or has already been used." }

    const hashedToken = hashToken(raw)
    const hashedPassword = await hash(parsed.data.password, 12)

    try {
        return await db.$transaction(async (tx) => {
            const row = await tx.verificationToken.findUnique({
                where: { token: hashedToken },
            })
            if (!row || !row.identifier.startsWith(RESET_PREFIX)) {
                return { error: "This reset link is invalid or has already been used." }
            }
            if (row.expires.getTime() < Date.now()) {
                await tx.verificationToken.delete({ where: { token: hashedToken } })
                return { error: "This reset link has expired. Request a new one." }
            }

            const userId = row.identifier.slice(RESET_PREFIX.length)
            const user = await tx.user.findUnique({
                where: { id: userId },
                select: { id: true },
            })
            if (!user) {
                await tx.verificationToken.delete({ where: { token: hashedToken } })
                return { error: "This reset link is invalid or has already been used." }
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
            return { ok: true as const }
        })
    } catch (error) {
        console.error("password reset failed:", error instanceof Error ? error.message : error)
        return { error: "Could not reset the password" }
    }
}
