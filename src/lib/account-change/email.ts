import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"

const log = createLogger("account-change")
import { normalizeEmail } from "@/lib/email-verification"
import {
    changeCodes,
    currentPasswordMatches,
    EMAIL_CURRENT,
    EMAIL_NEW,
    EMAIL_UNLOCKED,
    issueCode,
    markUnlocked,
    signedInUser,
    verifyCode,
    type Result,
} from "@/lib/account-change/codes"
import { accountSettingsFor, ensureCodes, fail } from "@/lib/account-change/settings"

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

/** Returns false when `email` already belongs to a different user. */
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
