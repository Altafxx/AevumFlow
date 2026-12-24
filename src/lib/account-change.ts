import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto"
import { hash, compare } from "bcrypt"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Locale } from "@/lib/i18n/messages"
import { createLogger } from "@/lib/logger"

const log = createLogger("account-change")
import { getActor } from "@/lib/access"
import { renderEmail } from "@/lib/email-template"
import { normalizeEmail } from "@/lib/email-verification"
import { accountNameSchema, fullNameFromParts, passwordChangeSchema, usernameSchema, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { getSiteSettings } from "@/lib/site-settings"
import { mailDeliveryAvailable, sendMail, smtpConfigurationError } from "@/lib/smtp"
import type { AccountSettingsView, EmailStep, PasswordStep } from "@/lib/account-settings"

const CODE_TTL_MS = 10 * 60 * 1000
const UNLOCK_TTL_MS = 15 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_ATTEMPTS = 5
export const USERNAME_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000
export const USERNAME_HOLD_MS = 7 * 24 * 60 * 60 * 1000

const EMAIL_CURRENT = "email-current"
const EMAIL_NEW = "email-new"
const EMAIL_UNLOCKED = "email-unlocked"
const PASSWORD = "password"
const PASSWORD_UNLOCKED = "password-unlocked"

type Result = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

function hashCode(salt: string, code: string) {
    return createHash("sha256").update(`${salt}:${code}`).digest("hex")
}

function codesMatch(salt: string, expectedHash: string, code: string) {
    const actual = Buffer.from(hashCode(salt, code))
    const expected = Buffer.from(expectedHash)
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
}

type CodeCopy = { heading: string; intro: string; note: string; reason: string }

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

async function mailReady() {
    return (await smtpConfigurationError()) === null
}

async function changeCodes() {
    if (!await mailReady()) return { email: false, password: false }
    const settings = await getSiteSettings()
    return {
        email: settings.requireEmailChangeCode,
        password: settings.requirePasswordChangeCode,
    }
}

async function ensureCodes(userId: string, kind: "email" | "password"): Promise<Result | null> {
    const { t } = await getServerTranslations()
    if (!await mailReady()) return fail(userId, t("server.accountChange.mailNotConfigured"))
    const required = kind === "email"
        ? (await getSiteSettings()).requireEmailChangeCode
        : (await getSiteSettings()).requirePasswordChangeCode
    if (!required) return fail(userId, kind === "email" ? t("server.accountChange.emailCodesOff") : t("server.accountChange.passwordCodesOff"))
    return null
}

async function clearExpired(userId: string) {
    await db.accountChangeChallenge.deleteMany({
        where: { userId, expires: { lt: new Date() } },
    })
}

/**
 * Builds the `AccountSettingsView` for a user after pruning expired change challenges,
 * deriving the current email/password verification steps and username cooldown timestamp.
 */
export async function accountSettingsFor(userId: string): Promise<AccountSettingsView | null> {
    await clearExpired(userId)
    const user = await db.user.findUnique({
        where: { id: userId },
        select: {
            name: true,
            firstName: true,
            middleName: true,
            lastName: true,
            username: true,
            image: true,
            dateOfBirth: true,
            usernameChangedAt: true,
            email: true,
            hashedPassword: true,
            totpEnabled: true,
            emailTwoFactorEnabled: true,
            isPrivate: true,
        },
    })
    if (!user) return null

    const challenges = await db.accountChangeChallenge.findMany({
        where: { userId },
        select: { purpose: true, target: true },
    })
    const purposes = new Set(challenges.map((challenge) => challenge.purpose))
    const pending = challenges.find((challenge) => challenge.purpose === EMAIL_NEW)

    const codes = await changeCodes()
    let emailStep: EmailStep = "idle"
    let passwordStep: PasswordStep = "idle"
    if (codes.email) {
        if (purposes.has(EMAIL_NEW)) emailStep = "verify-new"
        else if (purposes.has(EMAIL_UNLOCKED)) emailStep = "enter-new"
        else if (purposes.has(EMAIL_CURRENT)) emailStep = "verify-current"
        else if (!user.email) emailStep = "enter-new"
    }
    if (codes.password) {
        if (purposes.has(PASSWORD_UNLOCKED)) passwordStep = "choose-password"
        else if (purposes.has(PASSWORD)) passwordStep = "verify-code"
    }

    const nextChangeAt = user.usernameChangedAt
        ? new Date(user.usernameChangedAt.getTime() + USERNAME_CHANGE_COOLDOWN_MS)
        : null

    return {
        name: user.name ?? "",
        firstName: user.firstName ?? "",
        middleName: user.middleName ?? "",
        lastName: user.lastName ?? "",
        username: user.username,
        image: user.image ?? null,
        dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : "",
        usernameNextChangeAt: nextChangeAt && nextChangeAt > new Date() ? nextChangeAt.toISOString() : null,
        email: user.email ?? "",
        emailCodeRequired: codes.email,
        passwordCodeRequired: codes.password,
        hasPassword: Boolean(user.hashedPassword),
        emailStep,
        pendingEmail: pending?.target ?? null,
        passwordStep,
        totpEnabled: user.totpEnabled,
        emailTwoFactorEnabled: user.emailTwoFactorEnabled,
        isPrivate: user.isPrivate,
        smtpAvailable: await mailDeliveryAvailable(),
    }
}

/** Toggles the signed-in user's `isPrivate` profile flag and returns the refreshed account settings view. */
export async function updateAccountPrivacy(isPrivate: boolean): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInPrivacy") }

    await db.user.update({
        where: { id: user.id },
        data: { isPrivate: Boolean(isPrivate) },
    })

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
}

/** Returns the `AccountSettingsView` for the currently signed-in user, or null when unauthenticated. */
export async function getAccountSettings() {
    const actor = await getActor()
    if (!actor.id) return null
    return accountSettingsFor(actor.id)
}

async function signedInUser() {
    const actor = await getActor()
    if (!actor.id) return null
    return db.user.findUnique({
        where: { id: actor.id },
        select: { id: true, name: true, username: true, usernameChangedAt: true, email: true, hashedPassword: true },
    })
}

/** Validates and updates the signed-in user's name parts, derived full display name, and optional date of birth. */
export async function updateAccountProfileDetails(input: {
    firstName: string
    middleName?: string
    lastName: string
    dateOfBirth?: string
}): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInProfile") }

    const parsed = userProfileDetailsSchema.safeParse(input)
    if (!parsed.success) return fail(user.id, zodError(parsed.error, locale))

    const { firstName, middleName, lastName, dateOfBirth } = parsed.data
    const fullName = fullNameFromParts({ firstName, middleName, lastName })

    await db.user.update({
        where: { id: user.id },
        data: {
            firstName,
            middleName: middleName || null,
            lastName,
            name: fullName,
            dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`) : null,
        },
    })

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
}

/**
 * Changes the signed-in user's username, enforcing a 24-hour change cooldown, uniqueness,
 * and a 7-day hold (`previousUsername`) on recently released usernames.
 */
export async function updateAccountUsername(rawUsername: string): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInUsername") }

    const parsed = usernameSchema.safeParse(rawUsername)
    if (!parsed.success) return fail(user.id, zodError(parsed.error, locale))

    const next = parsed.data
    if (next === user.username) {
        const settings = await accountSettingsFor(user.id)
        return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
    }

    const now = new Date()
    if (user.usernameChangedAt && now.getTime() - user.usernameChangedAt.getTime() < USERNAME_CHANGE_COOLDOWN_MS) {
        return fail(user.id, t("server.accountChange.usernameCooldown"))
    }

    const existing = await db.user.findUnique({ where: { username: next }, select: { id: true } })
    if (existing && existing.id !== user.id) {
        return fail(user.id, t("server.accountChange.usernameTaken"))
    }

    const held = await db.previousUsername.findUnique({
        where: { username: next },
        select: { userId: true, releasedAt: true },
    })
    if (held && held.userId !== user.id && held.releasedAt > now) {
        return fail(user.id, t("server.accountChange.usernameHeld"))
    }

    try {
        await db.$transaction([
            db.previousUsername.deleteMany({ where: { username: next } }),
            db.previousUsername.upsert({
                where: { username: user.username },
                create: {
                    username: user.username,
                    userId: user.id,
                    releasedAt: new Date(now.getTime() + USERNAME_HOLD_MS),
                },
                update: {
                    userId: user.id,
                    releasedAt: new Date(now.getTime() + USERNAME_HOLD_MS),
                },
            }),
            db.user.update({
                where: { id: user.id },
                data: {
                    username: next,
                    usernameChangedAt: now,
                },
            }),
        ])
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, t("server.accountChange.usernameTaken"))
        }
        throw error
    }

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
}

async function fail(userId: string, error: string): Promise<Result> {
    const settings = await accountSettingsFor(userId)
    return settings ? { error, settings } : { error }
}

/** Returns the first password-change rule violation in `locale`, or null when the password and confirmation are valid. */
function passwordError(password: string, confirmation: string, locale: Locale) {
    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
    if (!parsed.success) return zodError(parsed.error, locale)
    return null
}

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
async function issueCode(input: {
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
async function verifyCode(userId: string, purpose: string, code: string): Promise<{ error: string } | { ok: true; target: string | null }> {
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

async function markUnlocked(userId: string, purpose: string) {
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

async function currentPasswordMatches(hashedPassword: string | null, currentPassword: string) {
    if (!hashedPassword) return true
    if (!currentPassword) return false
    return compare(currentPassword, hashedPassword)
}

/** Validates and updates the signed-in user's display name. */
export async function updateAccountName(name: string): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }

    const parsedName = accountNameSchema.safeParse(name)
    if (!parsedName.success) return fail(user.id, zodError(parsedName.error, locale))
    const nextName = parsedName.data

    await db.user.update({ where: { id: user.id }, data: { name: nextName } })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.nameUpdateFailed") }
}

/** Emails a verification code to the user's current address to start an email change, clearing any prior new-email steps. */
export async function sendCurrentEmailCode(): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked
    if (!user.email) return fail(user.id, t("server.accountChange.addEmailFirst"))

    const sent = await issueCode({
        userId: user.id,
        purpose: EMAIL_CURRENT,
        to: user.email,
        subject: "Confirm your AevumFlow email",
        copy: {
            heading: "Confirm it's you",
            intro: "Enter this code in Account settings to unlock changing your email address.",
            note: "If you didn't ask to change your email, ignore this email. Nothing changes without this code.",
            reason: "You're getting this because an email change was started on your AevumFlow account.",
        },
    })
    if ("error" in sent) return fail(user.id, sent.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_UNLOCKED, EMAIL_NEW] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.sendCodeFailed") }
}

/** Verifies the current-email challenge code and creates a 15-minute unlock challenge allowing a new email to be entered. */
export async function verifyCurrentEmailCode(code: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, EMAIL_CURRENT, code)
    if ("error" in verified) return fail(user.id, verified.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: EMAIL_CURRENT },
    })
    await markUnlocked(user.id, EMAIL_UNLOCKED)
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.confirmCodeFailed") }
}

async function emailAvailable(userId: string, email: string) {
    const existing = await db.user.findUnique({
        where: { email },
        select: { id: true },
    })
    if (existing && existing.id !== userId) return false
    return true
}

/**
 * Validates availability of the requested new email and sends it a verification code.
 * Requires the current-email unlock challenge when the account already has an email.
 */
export async function sendNewEmailCode(email: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const nextEmail = normalizeEmail(email || "")
    if (!nextEmail) return fail(user.id, t("server.common.enterValidEmail"))
    if (nextEmail === user.email) return fail(user.id, t("server.accountChange.alreadyYourEmail"))
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, t("server.accountChange.emailInUse"))

    if (user.email) {
        const unlocked = await db.accountChangeChallenge.findFirst({
            where: { userId: user.id, purpose: EMAIL_UNLOCKED, expires: { gt: new Date() } },
        })
        if (!unlocked) return fail(user.id, t("server.accountChange.confirmCurrentFirst"))
    }

    const sent = await issueCode({
        userId: user.id,
        purpose: EMAIL_NEW,
        target: nextEmail,
        to: nextEmail,
        subject: "Confirm your new AevumFlow email",
        copy: {
            heading: "Confirm your new email",
            intro: "Enter this code in Account settings to start using this address for your AevumFlow account.",
            note: "If you didn't ask for this, ignore this email. This address won't be added to any account.",
            reason: "You're getting this because this address was entered as the new email for an AevumFlow account.",
        },
    })
    if ("error" in sent) return fail(user.id, sent.error)

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.sendCodeFailed") }
}

/** Verifies the new-email challenge code, updates `email` and `emailVerified`, and clears all email-change challenges. */
export async function verifyNewEmailCode(code: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, EMAIL_NEW, code)
    if ("error" in verified) return fail(user.id, verified.error)
    const nextEmail = verified.target ? normalizeEmail(verified.target) : null
    if (!nextEmail) return fail(user.id, t("server.accountChange.sendNewFirst"))
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, t("server.accountChange.emailInUse"))

    try {
        await db.user.update({
            where: { id: user.id },
            data: { email: nextEmail, emailVerified: new Date() },
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, t("server.accountChange.emailInUse"))
        }
        log.error("Could not change email", { err: error })
        return fail(user.id, t("server.accountChange.changeEmailFailed"))
    }

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_CURRENT, EMAIL_NEW, EMAIL_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.changeEmailFailed") }
}

/**
 * Updates the signed-in user's email directly using their current password.
 * Blocked when email-change codes are enabled and SMTP is configured.
 */
export async function updateEmailWithPassword(email: string, currentPassword: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    if ((await changeCodes()).email) return fail(user.id, t("server.accountChange.confirmEmailCodesFirst"))

    const nextEmail = normalizeEmail(email || "")
    if (!nextEmail) return fail(user.id, t("server.common.enterValidEmail"))
    if (nextEmail === user.email) return fail(user.id, t("server.accountChange.alreadyYourEmail"))
    if (!await currentPasswordMatches(user.hashedPassword, currentPassword)) {
        return fail(user.id, t("server.common.currentPasswordIncorrect"))
    }
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, t("server.accountChange.emailInUse"))

    try {
        await db.user.update({
            where: { id: user.id },
            data: { email: nextEmail, emailVerified: new Date() },
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, t("server.accountChange.emailInUse"))
        }
        log.error("Could not change email", { err: error })
        return fail(user.id, t("server.accountChange.changeEmailFailed"))
    }

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.changeEmailFailed") }
}

/** Emails a verification code to the signed-in user's address to authorize a password change, clearing any prior unlock. */
export async function sendPasswordCode(): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked
    if (!user.email) return fail(user.id, t("server.accountChange.addEmailBeforeReset"))

    const sent = await issueCode({
        userId: user.id,
        purpose: PASSWORD,
        to: user.email,
        subject: "Reset your AevumFlow password",
        copy: {
            heading: "Confirm your password change",
            intro: "Enter this code in Account settings to set a new password.",
            note: "If you didn't ask for this, ignore this email and your password stays the same. You can sign out other sessions in Account settings.",
            reason: "You're getting this because a password change was started on your AevumFlow account.",
        },
    })
    if ("error" in sent) return fail(user.id, sent.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: PASSWORD_UNLOCKED },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.sendCodeFailed") }
}

/** Verifies the password-change email code and creates a 15-minute unlock challenge allowing a new password to be saved. */
export async function verifyPasswordCode(code: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, PASSWORD, code)
    if ("error" in verified) return fail(user.id, verified.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: PASSWORD },
    })
    await markUnlocked(user.id, PASSWORD_UNLOCKED)
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.confirmCodeFailed") }
}

/** Validates the new password, saves its bcrypt hash, and clears pending password-change challenges. */
async function savePassword(userId: string, password: string, confirmation: string): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const invalid = passwordError(password, confirmation, locale)
    if (invalid) return fail(userId, invalid)

    await db.user.update({
        where: { id: userId },
        data: { hashedPassword: await hash(password, 12) },
    })
    await db.accountChangeChallenge.deleteMany({
        where: { userId, purpose: { in: [PASSWORD, PASSWORD_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(userId)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.passwordUpdateFailed") }
}

/** Updates the signed-in user's password after confirming an active password-unlock email challenge. */
export async function updatePasswordAfterCode(password: string, confirmation: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked

    const unlocked = await db.accountChangeChallenge.findFirst({
        where: { userId: user.id, purpose: PASSWORD_UNLOCKED, expires: { gt: new Date() } },
    })
    if (!unlocked) return fail(user.id, t("server.accountChange.confirmEmailCodeSentFirst"))
    return savePassword(user.id, password, confirmation)
}

/**
 * Updates the signed-in user's password after checking `currentPassword`.
 * Blocked when password-change email codes are required and the account has an email.
 */
export async function updatePasswordWithCurrent(currentPassword: string, password: string, confirmation: string): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    if ((await changeCodes()).password && user.email) return fail(user.id, t("server.accountChange.confirmPasswordCodeFirst"))
    if (!await currentPasswordMatches(user.hashedPassword, currentPassword)) {
        return fail(user.id, t("server.common.currentPasswordIncorrect"))
    }
    return savePassword(user.id, password, confirmation)
}

/** Clears the pending new-email verification challenge so the user can enter a different address. */
export async function restartNewEmail(): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: EMAIL_NEW },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.changeEmailFailed") }
}

/** Cancels an in-progress email change by deleting all email-change challenges for the signed-in user. */
export async function cancelEmailChange(): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_CURRENT, EMAIL_NEW, EMAIL_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.cancelEmailFailed") }
}

/** Cancels an in-progress password change by deleting all password-change challenges for the signed-in user. */
export async function cancelPasswordReset(): Promise<Result> {
    const { t } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [PASSWORD, PASSWORD_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.cancelPasswordFailed") }
}
