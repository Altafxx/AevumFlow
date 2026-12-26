import { createHash, randomInt, timingSafeEqual } from "crypto"
import bcrypt from "bcrypt"
import QRCode from "qrcode"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { renderEmail } from "@/lib/email-template"
import { mailDeliveryAvailable, sendMail } from "@/lib/smtp"
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from "@/lib/totp"

const EMAIL_CODE_TTL_MS = 10 * 60 * 1000 // 10 minutes
const MAX_EMAIL_ATTEMPTS = 5

function hashCode(code: string): string {
    return createHash("sha256").update(code.trim()).digest("hex")
}

function generateSixDigitCode(): string {
    return String(randomInt(0, 1_000_000)).padStart(6, "0")
}

/**
 * Generates and stores a pending TOTP secret (`totpEnabled: false`) for the user
 * and returns the secret, `otpauth://` URI, and QR code data URL for authenticator enrollment.
 */
export async function beginTotpSetup(userId: string): Promise<
    | { ok: true; secret: string; otpauthUri: string; qrDataUrl: string }
    | { error: string }
> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, username: true },
    })
    if (!user) return { error: t("server.common.accountNotFound") }

    const secret = generateTotpSecret()
    const accountName = user.email || `@${user.username}`
    const otpauthUri = buildOtpAuthUri({ secret, accountName })
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 })

    await db.user.update({
        where: { id: user.id },
        data: { totpSecret: secret, totpEnabled: false },
    })

    return { ok: true, secret, otpauthUri, qrDataUrl }
}

/** Verifies a 6-digit code against the user's pending TOTP secret and activates TOTP (`totpEnabled: true`). */
export async function confirmTotpSetup(userId: string, code: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, totpSecret: true },
    })
    if (!user || !user.totpSecret) {
        return { error: t("server.twoFactor.startSetupFirst") }
    }
    if (!verifyTotpCode(user.totpSecret, code)) {
        return { error: t("server.twoFactor.invalidTotp") }
    }

    await db.user.update({
        where: { id: user.id },
        data: { totpEnabled: true },
    })
    return { ok: true }
}

/** Disables TOTP and clears the stored secret after verifying the user's current password (if one is set). */
export async function disableTotp(userId: string, currentPassword: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, hashedPassword: true },
    })
    if (!user) return { error: t("server.common.accountNotFound") }
    if (user.hashedPassword) {
        const valid = await bcrypt.compare(currentPassword, user.hashedPassword)
        if (!valid) return { error: t("server.common.currentPasswordIncorrect") }
    }

    await db.user.update({
        where: { id: user.id },
        data: { totpEnabled: false, totpSecret: null },
    })
    return { ok: true }
}

/** Enables email-based 2FA for the user, requiring a saved email address and active SMTP delivery. */
export async function enableEmailTwoFactor(userId: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, emailVerified: true },
    })
    if (!user) return { error: t("server.common.accountNotFound") }
    if (!user.email) return { error: t("server.twoFactor.addEmailFirst") }
    if (!(await mailDeliveryAvailable())) {
        return { error: t("server.twoFactor.smtpOffByAdmin") }
    }

    await db.user.update({
        where: { id: user.id },
        data: { emailTwoFactorEnabled: true },
    })
    return { ok: true }
}

/** Disables email-based 2FA and clears pending login challenges after verifying the user's current password (if one is set). */
export async function disableEmailTwoFactor(userId: string, currentPassword: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, hashedPassword: true },
    })
    if (!user) return { error: t("server.common.accountNotFound") }
    if (user.hashedPassword) {
        const valid = await bcrypt.compare(currentPassword, user.hashedPassword)
        if (!valid) return { error: t("server.common.currentPasswordIncorrect") }
    }

    await db.loginTwoFactorChallenge.deleteMany({ where: { userId: user.id } })
    await db.user.update({
        where: { id: user.id },
        data: { emailTwoFactorEnabled: false },
    })
    return { ok: true }
}

/** Replaces any pending login 2FA challenge with a fresh 10-minute 6-digit code and emails it to the user. */
export async function sendLoginTwoFactorEmail(userId: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, name: true },
    })
    if (!user?.email) return { error: t("server.twoFactor.noEmail") }
    if (!(await mailDeliveryAvailable())) {
        return { error: t("server.twoFactor.mailUnavailable") }
    }

    const code = generateSixDigitCode()
    const expiresAt = new Date(Date.now() + EMAIL_CODE_TTL_MS)

    await db.loginTwoFactorChallenge.deleteMany({ where: { userId: user.id } })
    await db.loginTwoFactorChallenge.create({
        data: {
            userId: user.id,
            codeHash: hashCode(code),
            expiresAt,
        },
    })

    try {
        await sendMail({
            to: user.email,
            subject: "Your AevumFlow sign-in code",
            ...renderEmail({
                preheader: `${code} is your AevumFlow sign-in code.`,
                heading: "Your sign-in code",
                paragraphs: [["Enter this code on the sign-in page to finish signing in."]],
                code,
                expires: "Expires in 10 minutes",
                note: "If you didn't try to sign in, someone may know your password. Change it in Account settings.",
                reason: "You're getting this because two-step sign-in is on for your AevumFlow account.",
            }),
        })
        return { ok: true }
    } catch (error) {
        return { error: error instanceof Error ? error.message : t("server.twoFactor.sendFailed") }
    }
}

/**
 * Verifies a 6-digit login 2FA email code in constant time, incrementing failed attempts (max 5)
 * and deleting all challenges for the user on success.
 */
export async function verifyLoginTwoFactorEmail(userId: string, code: string): Promise<boolean> {
    const normalized = code.replace(/\s+/g, "")
    if (!/^\d{6}$/.test(normalized)) return false

    const challenge = await db.loginTwoFactorChallenge.findFirst({
        where: { userId, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
    })
    if (!challenge || challenge.attempts >= MAX_EMAIL_ATTEMPTS) return false

    const expected = Buffer.from(challenge.codeHash)
    const provided = Buffer.from(hashCode(normalized))
    const matches = expected.length === provided.length && timingSafeEqual(expected, provided)

    if (!matches) {
        await db.loginTwoFactorChallenge.update({
            where: { id: challenge.id },
            data: { attempts: { increment: 1 } },
        })
        return false
    }

    await db.loginTwoFactorChallenge.deleteMany({ where: { userId } })
    return true
}
