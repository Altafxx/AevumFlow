import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto"
import { compare } from "bcrypt"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Locale } from "@/lib/i18n/messages"
import { createLogger } from "@/lib/logger"

const log = createLogger("account-change")
import { getActor } from "@/lib/access"
import { renderEmail } from "@/lib/email-template"
import { passwordChangeSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { getSiteSettings } from "@/lib/site-settings"
import { sendMail, smtpConfigurationError } from "@/lib/smtp"
import type { AccountSettingsView } from "@/lib/account-settings"

const CODE_TTL_MS = 10 * 60 * 1000
const UNLOCK_TTL_MS = 15 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_ATTEMPTS = 5
export const USERNAME_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000
export const USERNAME_HOLD_MS = 7 * 24 * 60 * 60 * 1000

export const EMAIL_CURRENT = "email-current"
export const EMAIL_NEW = "email-new"
export const EMAIL_UNLOCKED = "email-unlocked"
export const PASSWORD = "password"
export const PASSWORD_UNLOCKED = "password-unlocked"

export type Result = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

/** Hashes a challenge code with its salt using SHA-256. */
function hashCode(salt: string, code: string) {
    return createHash("sha256").update(`${salt}:${code}`).digest("hex")
}

/** Compares a submitted code against the stored hash in constant time. */
function codesMatch(salt: string, expectedHash: string, code: string) {
    const actual = Buffer.from(hashCode(salt, code))
    const expected = Buffer.from(expectedHash)
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
}

export type CodeCopy = { heading: string; intro: string; note: string; reason: string }

/** Renders the confirmation-code email for the given copy and code. */
function codeMessage(copy: CodeCopy, code: string) {
    return renderEmail({
        preheader: `${code} is your AevumFlow confirmation code.`,
        heading: copy.heading,
        paragraphs: [[copy.intro]],
        code,
        expires: "Expires in 10 minutes",
        note: copy.note,
        reason: copy.reason,
    })
}

/** Returns true when SMTP is configured well enough to send mail. */
export async function mailReady() {
    return (await smtpConfigurationError()) === null
}

/** Returns whether email and password changes currently require emailed codes. */
export async function changeCodes() {
    if (!await mailReady()) return { email: false, password: false }
    const settings = await getSiteSettings()
    return {
        email: settings.requireEmailChangeCode,
        password: settings.requirePasswordChangeCode,
    }
}

/** Deletes the user's expired account-change challenges. */
export async function clearExpired(userId: string) {
    await db.accountChangeChallenge.deleteMany({
        where: { userId, expires: { lt: new Date() } },
    })
}

/** Loads the signed-in user's account fields used by account-change flows, or null when unauthenticated. */
export async function signedInUser() {
    const actor = await getActor()
    if (!actor.id) return null
    return db.user.findUnique({
        where: { id: actor.id },
        select: { id: true, name: true, username: true, usernameChangedAt: true, email: true, hashedPassword: true },
    })
}

/** Returns the first password-change rule violation in `locale`, or null when the password and confirmation are valid. */
export function passwordError(password: string, confirmation: string, locale: Locale) {
    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
    if (!parsed.success) return zodError(parsed.error, locale)
    return null
}

/** Returns the latest challenge for `purpose` if it was issued within the resend cooldown, else null. */
async function recentChallenge(userId: string, purpose: string) {
    const existing = await db.accountChangeChallenge.findFirst({
        where: { userId, purpose },
        orderBy: { createdAt: "desc" },
    })
    if (!existing) return null
    if (Date.now() - existing.createdAt.getTime() < RESEND_COOLDOWN_MS) return existing
    return null
}

/**
 * Generates a salted 6-digit 10-minute challenge code, stores its hash, and emails it to `input.to`.
 * Enforces a 60-second resend cooldown and deletes the challenge row if email delivery fails.
 */
export async function issueCode(input: {
    userId: string
    purpose: string
    target?: string | null
    to: string
    subject: string
    copy: CodeCopy
}): Promise<{ error: string } | { ok: true }> {
    const { t } = await getServerTranslations()
    const recent = await recentChallenge(input.userId, input.purpose)
    if (recent) {
        return { error: t("server.accountChange.codeJustSent") }
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0")
    const salt = randomBytes(16).toString("hex")
    await db.accountChangeChallenge.deleteMany({
        where: { userId: input.userId, purpose: input.purpose },
    })
    const created = await db.accountChangeChallenge.create({
        data: {
            userId: input.userId,
            purpose: input.purpose,
            target: input.target ?? null,
            salt,
            codeHash: hashCode(salt, code),
            expires: new Date(Date.now() + CODE_TTL_MS),
        },
    })

    const message = codeMessage(input.copy, code)
    try {
        await sendMail({
            to: input.to,
            subject: input.subject,
            text: message.text,
            html: message.html,
        })
    } catch (error) {
        await db.accountChangeChallenge.delete({ where: { id: created.id } }).catch(() => undefined)
        log.error("Account code email failed", { err: error })
        return { error: t("server.accountChange.codeEmailFailed") }
    }

    return { ok: true as const }
}

/**
 * Verifies a 6-digit challenge code in constant time, deleting expired challenges
 * and incrementing or invalidating after 5 failed attempts.
 */
export async function verifyCode(userId: string, purpose: string, code: string): Promise<{ error: string } | { ok: true; target: string | null }> {
    const { t } = await getServerTranslations()
    const normalized = code.trim()
    if (!/^\d{6}$/.test(normalized)) return { error: t("server.accountChange.enterCode") }

    const row = await db.accountChangeChallenge.findFirst({
        where: { userId, purpose },
        orderBy: { createdAt: "desc" },
    })
    if (!row || row.expires.getTime() < Date.now()) {
        if (row) await db.accountChangeChallenge.delete({ where: { id: row.id } }).catch(() => undefined)
        return { error: t("server.accountChange.codeExpired") }
    }

    if (!codesMatch(row.salt, row.codeHash, normalized)) {
        const attempts = row.attempts + 1
        if (attempts >= MAX_ATTEMPTS) {
            await db.accountChangeChallenge.delete({ where: { id: row.id } })
            return { error: t("server.accountChange.tooManyAttempts") }
        }
        await db.accountChangeChallenge.update({
            where: { id: row.id },
            data: { attempts },
        })
        return { error: t("server.accountChange.codeInvalid") }
    }

    return { ok: true as const, target: row.target }
}

/** Replaces any `purpose` challenge with a 15-minute unlock marker for the user. */
export async function markUnlocked(userId: string, purpose: string) {
    await db.accountChangeChallenge.deleteMany({ where: { userId, purpose } })
    await db.accountChangeChallenge.create({
        data: {
            userId,
            purpose,
            salt: randomBytes(16).toString("hex"),
            codeHash: randomBytes(16).toString("hex"),
            expires: new Date(Date.now() + UNLOCK_TTL_MS),
        },
    })
}

/** Checks `currentPassword` against the stored hash; accounts without a password always match. */
export async function currentPasswordMatches(hashedPassword: string | null, currentPassword: string) {
    if (!hashedPassword) return true
    if (!currentPassword) return false
    return compare(currentPassword, hashedPassword)
}
