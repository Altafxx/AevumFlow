import { hash } from "bcrypt"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { db } from "@/lib/db-client"
import { revokeOtherUserSessions } from "@/lib/user-sessions"
import { getServerTranslations } from "@/lib/i18n/server"
import {
    changeCodes,
    currentPasswordMatches,
    issueCode,
    markUnlocked,
    PASSWORD,
    PASSWORD_UNLOCKED,
    passwordError,
    signedInUser,
    verifyCode,
    type Result,
} from "@/lib/account-change/codes"
import { accountSettingsFor, ensureCodes, fail } from "@/lib/account-change/settings"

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

/** Validates the new password, saves its bcrypt hash, clears pending password-change challenges, and signs out every other session. */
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
    const session = await getServerSession(authOptions)
    await revokeOtherUserSessions(userId, session?.sessionId ?? null)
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
