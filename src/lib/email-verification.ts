import { createHash, randomBytes } from "crypto"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import { appBaseUrl, renderEmail } from "@/lib/email-template"

const log = createLogger("email-verification")
import { sendMail, smtpConfigurationError } from "@/lib/smtp"
import { emailSchema } from "@/lib/schemas/account"

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000

/** Trims, lowercases, and validates an email address against `emailSchema`, returning null if invalid. */
export function normalizeEmail(value: string) {
    const parsed = emailSchema.safeParse(value || "")
    return parsed.success ? parsed.data : null
}

function hashToken(raw: string) {
    return createHash("sha256").update(raw).digest("hex")
}

function isRawToken(raw: string) {
    return /^[a-f0-9]{64}$/.test(raw)
}

function verificationMessage(email: string, rawToken: string) {
    const { text, html } = renderEmail({
        preheader: "Confirm your email to finish creating your AevumFlow account.",
        heading: "Confirm your email",
        paragraphs: [["You're one step away from your AevumFlow account. Confirm that ", { strong: email }, " is your address."]],
        action: { label: "Confirm email", url: `${appBaseUrl()}/verify-email?token=${rawToken}` },
        expires: "Expires in 24 hours",
        note: "If you didn't create an AevumFlow account, ignore this email. Nothing is activated without this link.",
        reason: "You're getting this because someone signed up for AevumFlow with this address.",
    })
    return { email, text, html }
}

/**
 * Creates a hashed 24-hour verification token and emails the verification link to an unverified user,
 * respecting a 60-second resend cooldown and pruning prior tokens on success. Throws if SMTP is misconfigured or delivery fails.
 */
export async function issueVerificationEmail(email: string) {
    const configError = await smtpConfigurationError()
    if (configError) {
        throw new Error(configError)
    }

    const user = await db.user.findUnique({
        where: { email },
        select: { id: true, email: true, emailVerified: true },
    })

    if (!user?.email || user.emailVerified) {
        return { sent: false as const, reason: "skipped" as const }
    }

    const existing = await db.verificationToken.findFirst({
        where: { identifier: user.email },
        orderBy: { expires: "desc" },
    })

    if (existing && existing.expires.getTime() - Date.now() > VERIFICATION_TTL_MS - RESEND_COOLDOWN_MS) {
        return { sent: false as const, reason: "throttled" as const }
    }

    const rawToken = randomBytes(32).toString("hex")
    const hashed = hashToken(rawToken)
    const expires = new Date(Date.now() + VERIFICATION_TTL_MS)

    await db.verificationToken.create({
        data: {
            identifier: user.email,
            token: hashed,
            expires,
        },
    })

    const message = verificationMessage(user.email, rawToken)

    try {
        await sendMail({
            to: message.email,
            subject: "Verify your AevumFlow account",
            text: message.text,
            html: message.html,
        })
    } catch (error) {
        await db.verificationToken.delete({ where: { token: hashed } }).catch(() => undefined)
        throw error
    }

    await db.verificationToken.deleteMany({
        where: {
            identifier: user.email,
            token: { not: hashed },
        },
    })

    return { sent: true as const, reason: "sent" as const, userId: user.id }
}

/** Checks whether a raw verification token exists and is unexpired without consuming it. */
export async function previewVerificationToken(raw: string) {
    if (!isRawToken(raw)) return "invalid" as const

    const row = await db.verificationToken.findUnique({
        where: { token: hashToken(raw) },
    })

    if (!row) return "invalid" as const
    if (row.expires.getTime() < Date.now()) return "expired" as const
    return "valid" as const
}

/**
 * Atomically verifies a raw email token, marks the user's `emailVerified` timestamp, and deletes all tokens for that email.
 * Expired tokens are deleted and reported as `"expired"`.
 */
export async function consumeVerificationToken(raw: string) {
    if (!isRawToken(raw)) return "invalid" as const

    const hashed = hashToken(raw)

    try {
        const result = await db.$transaction(async (tx) => {
            const row = await tx.verificationToken.findUnique({
                where: { token: hashed },
            })

            if (!row) return "invalid" as const

            if (row.expires.getTime() < Date.now()) {
                await tx.verificationToken.delete({ where: { token: hashed } })
                return "expired" as const
            }

            const user = await tx.user.findUnique({
                where: { email: row.identifier },
                select: { id: true },
            })

            if (!user) {
                await tx.verificationToken.deleteMany({ where: { identifier: row.identifier } })
                return "invalid" as const
            }

            await tx.user.update({
                where: { id: user.id },
                data: { emailVerified: new Date() },
            })
            await tx.verificationToken.deleteMany({
                where: { identifier: row.identifier },
            })

            return { userId: user.id }
        })
        if (typeof result === "string") return result
        await recordAuditLog({ scope: AuditScope.USER, action: "auth.email_verify", actorId: result.userId })
        return "verified" as const
    } catch (error) {
        log.error("Email verification failed", { err: error })
        return "invalid" as const
    }
}
