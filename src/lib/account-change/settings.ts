import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { getActor } from "@/lib/access"
import { getSiteSettings } from "@/lib/site-settings"
import { mailDeliveryAvailable } from "@/lib/smtp"
import type { AccountSettingsView, EmailStep, PasswordStep } from "@/lib/account-settings"
import {
    changeCodes,
    clearExpired,
    EMAIL_CURRENT,
    EMAIL_NEW,
    EMAIL_UNLOCKED,
    mailReady,
    PASSWORD,
    PASSWORD_UNLOCKED,
    signedInUser,
    USERNAME_CHANGE_COOLDOWN_MS,
    type Result,
} from "@/lib/account-change/codes"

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

/** Returns `error` together with the user's refreshed settings view when the account still exists. */
export async function fail(userId: string, error: string): Promise<Result> {
    const settings = await accountSettingsFor(userId)
    return settings ? { error, settings } : { error }
}

/** Returns a failure result when mail is unavailable or the site does not require codes for `kind`, else null. */
export async function ensureCodes(userId: string, kind: "email" | "password"): Promise<Result | null> {
    const { t } = await getServerTranslations()
    if (!await mailReady()) return fail(userId, t("server.accountChange.mailNotConfigured"))
    const required = kind === "email"
        ? (await getSiteSettings()).requireEmailChangeCode
        : (await getSiteSettings()).requirePasswordChangeCode
    if (!required) return fail(userId, kind === "email" ? t("server.accountChange.emailCodesOff") : t("server.accountChange.passwordCodesOff"))
    return null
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
