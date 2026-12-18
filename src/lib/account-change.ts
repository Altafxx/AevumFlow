import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto"
import { hash, compare } from "bcrypt"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db-client"
import { getActor } from "@/lib/access"
import { normalizeEmail } from "@/lib/email-verification"
import { accountNameSchema, passwordChangeSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { getSiteSettings } from "@/lib/site-settings"
import { sendMail, smtpConfigurationError } from "@/lib/smtp"
import type { AccountSettingsView, EmailStep, PasswordStep } from "@/lib/account-settings"

const CODE_TTL_MS = 10 * 60 * 1000
const UNLOCK_TTL_MS = 15 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_ATTEMPTS = 5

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

function escapeHtml(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
}

function codeMessage(intro: string, code: string) {
    const text = [
        intro,
        "",
        code,
        "",
        "This code expires in 10 minutes. If you did not request it, you can ignore this email.",
    ].join("\n")
    const html = [
        `<p>${escapeHtml(intro)}</p>`,
        `<p style="font-size:24px;font-weight:700;letter-spacing:0.3em">${escapeHtml(code)}</p>`,
        "<p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>",
    ].join("")
    return { text, html }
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
    if (!await mailReady()) return fail(userId, "Email delivery is not configured")
    const required = kind === "email"
        ? (await getSiteSettings()).requireEmailChangeCode
        : (await getSiteSettings()).requirePasswordChangeCode
    if (!required) return fail(userId, kind === "email" ? "Email codes are turned off" : "Password codes are turned off")
    return null
}

async function clearExpired(userId: string) {
    await db.accountChangeChallenge.deleteMany({
        where: { userId, expires: { lt: new Date() } },
    })
}

export async function accountSettingsFor(userId: string): Promise<AccountSettingsView | null> {
    await clearExpired(userId)
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true, hashedPassword: true },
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

    return {
        name: user.name ?? "",
        email: user.email ?? "",
        emailCodeRequired: codes.email,
        passwordCodeRequired: codes.password,
        hasPassword: Boolean(user.hashedPassword),
        emailStep,
        pendingEmail: pending?.target ?? null,
        passwordStep,
    }
}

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
        select: { id: true, name: true, email: true, hashedPassword: true },
    })
}

async function fail(userId: string, error: string): Promise<Result> {
    const settings = await accountSettingsFor(userId)
    return settings ? { error, settings } : { error }
}

function passwordError(password: string, confirmation: string) {
    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
    if (!parsed.success) return zodError(parsed.error)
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

async function issueCode(input: {
    userId: string
    purpose: string
    target?: string | null
    to: string
    subject: string
    intro: string
}): Promise<{ error: string } | { ok: true }> {
    const recent = await recentChallenge(input.userId, input.purpose)
    if (recent) {
        return { error: "A code was just sent. Wait a minute before requesting another." as const }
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

    const message = codeMessage(input.intro, code)
    try {
        await sendMail({
            to: input.to,
            subject: input.subject,
            text: message.text,
            html: message.html,
        })
    } catch (error) {
        await db.accountChangeChallenge.delete({ where: { id: created.id } }).catch(() => undefined)
        console.error("account code email failed:", error instanceof Error ? error.message : error)
        return { error: "Could not send the code. Check the email settings and try again." as const }
    }

    return { ok: true as const }
}

async function verifyCode(userId: string, purpose: string, code: string): Promise<{ error: string } | { ok: true; target: string | null }> {
    const normalized = code.trim()
    if (!/^\d{6}$/.test(normalized)) return { error: "Enter the 6-digit code" as const }

    const row = await db.accountChangeChallenge.findFirst({
        where: { userId, purpose },
        orderBy: { createdAt: "desc" },
    })
    if (!row || row.expires.getTime() < Date.now()) {
        if (row) await db.accountChangeChallenge.delete({ where: { id: row.id } }).catch(() => undefined)
        return { error: "That code has expired. Send a new one." as const }
    }

    if (!codesMatch(row.salt, row.codeHash, normalized)) {
        const attempts = row.attempts + 1
        if (attempts >= MAX_ATTEMPTS) {
            await db.accountChangeChallenge.delete({ where: { id: row.id } })
            return { error: "Too many attempts. Send a new code." as const }
        }
        await db.accountChangeChallenge.update({
            where: { id: row.id },
            data: { attempts },
        })
        return { error: "That code is not valid" as const }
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

export async function updateAccountName(name: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }

    const parsedName = accountNameSchema.safeParse(name)
    if (!parsedName.success) return fail(user.id, zodError(parsedName.error))
    const nextName = parsedName.data

    await db.user.update({ where: { id: user.id }, data: { name: nextName } })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not update the name" }
}

export async function sendCurrentEmailCode(): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked
    if (!user.email) return fail(user.id, "Add an email address first")

    const sent = await issueCode({
        userId: user.id,
        purpose: EMAIL_CURRENT,
        to: user.email,
        subject: "Confirm your AevumFlow email",
        intro: "Enter this code to confirm your current email address before it can be changed.",
    })
    if ("error" in sent) return fail(user.id, sent.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_UNLOCKED, EMAIL_NEW] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not send the code" }
}

export async function verifyCurrentEmailCode(code: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, EMAIL_CURRENT, code)
    if ("error" in verified) return fail(user.id, verified.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: EMAIL_CURRENT },
    })
    await markUnlocked(user.id, EMAIL_UNLOCKED)
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not confirm the code" }
}

async function emailAvailable(userId: string, email: string) {
    const existing = await db.user.findUnique({
        where: { email },
        select: { id: true },
    })
    if (existing && existing.id !== userId) return false
    return true
}

export async function sendNewEmailCode(email: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const nextEmail = normalizeEmail(email || "")
    if (!nextEmail) return fail(user.id, "Enter a valid email")
    if (nextEmail === user.email) return fail(user.id, "That is already your email")
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, "That email is already in use")

    if (user.email) {
        const unlocked = await db.accountChangeChallenge.findFirst({
            where: { userId: user.id, purpose: EMAIL_UNLOCKED, expires: { gt: new Date() } },
        })
        if (!unlocked) return fail(user.id, "Confirm the code sent to your current email first")
    }

    const sent = await issueCode({
        userId: user.id,
        purpose: EMAIL_NEW,
        target: nextEmail,
        to: nextEmail,
        subject: "Confirm your new AevumFlow email",
        intro: "Enter this code to confirm this address for your AevumFlow account.",
    })
    if ("error" in sent) return fail(user.id, sent.error)

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not send the code" }
}

export async function verifyNewEmailCode(code: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "email")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, EMAIL_NEW, code)
    if ("error" in verified) return fail(user.id, verified.error)
    const nextEmail = verified.target ? normalizeEmail(verified.target) : null
    if (!nextEmail) return fail(user.id, "Send a code to the new email first")
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, "That email is already in use")

    try {
        await db.user.update({
            where: { id: user.id },
            data: { email: nextEmail, emailVerified: new Date() },
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, "That email is already in use")
        }
        console.error("Could not change email", error instanceof Error ? error.message : error)
        return fail(user.id, "Could not change the email")
    }

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_CURRENT, EMAIL_NEW, EMAIL_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not change the email" }
}

export async function updateEmailWithPassword(email: string, currentPassword: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    if ((await changeCodes()).email) return fail(user.id, "Confirm the email codes before changing the email")

    const nextEmail = normalizeEmail(email || "")
    if (!nextEmail) return fail(user.id, "Enter a valid email")
    if (nextEmail === user.email) return fail(user.id, "That is already your email")
    if (!await currentPasswordMatches(user.hashedPassword, currentPassword)) {
        return fail(user.id, "Current password is incorrect")
    }
    if (!await emailAvailable(user.id, nextEmail)) return fail(user.id, "That email is already in use")

    try {
        await db.user.update({
            where: { id: user.id },
            data: { email: nextEmail, emailVerified: new Date() },
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, "That email is already in use")
        }
        console.error("Could not change email", error instanceof Error ? error.message : error)
        return fail(user.id, "Could not change the email")
    }

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not change the email" }
}

export async function sendPasswordCode(): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked
    if (!user.email) return fail(user.id, "Add an email address before resetting the password")

    const sent = await issueCode({
        userId: user.id,
        purpose: PASSWORD,
        to: user.email,
        subject: "Reset your AevumFlow password",
        intro: "Enter this code to reset your AevumFlow password.",
    })
    if ("error" in sent) return fail(user.id, sent.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: PASSWORD_UNLOCKED },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not send the code" }
}

export async function verifyPasswordCode(code: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked

    const verified = await verifyCode(user.id, PASSWORD, code)
    if ("error" in verified) return fail(user.id, verified.error)

    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: PASSWORD },
    })
    await markUnlocked(user.id, PASSWORD_UNLOCKED)
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not confirm the code" }
}

async function savePassword(userId: string, password: string, confirmation: string): Promise<Result> {
    const invalid = passwordError(password, confirmation)
    if (invalid) return fail(userId, invalid)

    await db.user.update({
        where: { id: userId },
        data: { hashedPassword: await hash(password, 12) },
    })
    await db.accountChangeChallenge.deleteMany({
        where: { userId, purpose: { in: [PASSWORD, PASSWORD_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(userId)
    return settings ? { ok: true, settings } : { error: "Could not update the password" }
}

export async function updatePasswordAfterCode(password: string, confirmation: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    const blocked = await ensureCodes(user.id, "password")
    if (blocked) return blocked

    const unlocked = await db.accountChangeChallenge.findFirst({
        where: { userId: user.id, purpose: PASSWORD_UNLOCKED, expires: { gt: new Date() } },
    })
    if (!unlocked) return fail(user.id, "Confirm the code sent to your email first")
    return savePassword(user.id, password, confirmation)
}

export async function updatePasswordWithCurrent(currentPassword: string, password: string, confirmation: string): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    if ((await changeCodes()).password && user.email) return fail(user.id, "Confirm the email code before changing the password")
    if (!await currentPasswordMatches(user.hashedPassword, currentPassword)) {
        return fail(user.id, "Current password is incorrect")
    }
    return savePassword(user.id, password, confirmation)
}

export async function restartNewEmail(): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: EMAIL_NEW },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not change the email" }
}

export async function cancelEmailChange(): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [EMAIL_CURRENT, EMAIL_NEW, EMAIL_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not cancel the email change" }
}

export async function cancelPasswordReset(): Promise<Result> {
    const user = await signedInUser()
    if (!user) return { error: "Sign in to change your account" }
    await db.accountChangeChallenge.deleteMany({
        where: { userId: user.id, purpose: { in: [PASSWORD, PASSWORD_UNLOCKED] } },
    })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: "Could not cancel the password reset" }
}
