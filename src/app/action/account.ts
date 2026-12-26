"use server"

import {
    cancelEmailChange,
    cancelPasswordReset,
    sendCurrentEmailCode,
    sendNewEmailCode,
    sendPasswordCode,
    updateAccountName,
    updateAccountPrivacy,
    updateAccountProfileDetails,
    updateAccountUsername,
    updateEmailWithPassword,
    updatePasswordAfterCode,
    updatePasswordWithCurrent,
    verifyCurrentEmailCode,
    restartNewEmail,
    verifyNewEmailCode,
    verifyPasswordCode,
} from "@/lib/account-change"
import type { AccountSettingsView } from "@/lib/account-settings"
import { getServerTranslations } from "@/lib/i18n/server"
import type { TranslationKey } from "@/lib/i18n/messages"
import { getActor } from "@/lib/access"
import { AuditScope, recordAuditLog, type AuditAction } from "@/lib/audit-log"
import { deleteAvatarFiles, saveAvatarFile } from "@/lib/avatar-storage"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import { headers } from "next/headers"
import { isLoginLocked, loginThrottleKeys, recordLoginFailure } from "@/lib/login-throttle"
import { isUserBanned } from "@/lib/user-ban"
import { viewerIp } from "@/lib/viewer-ip"

const log = createLogger("action:account")
import { ROUTES } from "@/lib/routes"
import {
    beginTotpSetup,
    confirmTotpSetup,
    disableEmailTwoFactor,
    disableTotp,
    enableEmailTwoFactor,
    sendLoginTwoFactorEmail,
} from "@/lib/two-factor"
import bcrypt from "bcrypt"
import { revalidatePath } from "next/cache"

const AVATAR_ERRORS: Record<string, TranslationKey> = {
    "Image file is empty": "server.account.avatarEmpty",
    "Profile picture must be 5 MB or smaller": "server.account.avatarTooLarge",
    "Unsupported image format. Use JPEG, PNG, WebP, or GIF.": "server.account.avatarFormat",
}

type AccountResult = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

/** Executes an account-change helper, logging unexpected errors and returning a generic failure payload. */
async function run(action: () => Promise<AccountResult>): Promise<AccountResult> {
    const { t } = await getServerTranslations()
    try {
        return await action()
    } catch (error) {
        log.error("Account update failed", { err: error })
        return { error: t("server.account.updateFailed") }
    }
}

/** Runs an account change and, when it succeeds, records it in the signed-in user's audit trail. */
async function audited(
    action: AuditAction,
    change: () => Promise<AccountResult>,
    metadata?: Record<string, unknown>,
): Promise<AccountResult> {
    const result = await run(change)
    if ("ok" in result) {
        const actor = await getActor()
        if (actor.id) await recordAuditLog({ scope: AuditScope.USER, action, actorId: actor.id, metadata })
    }
    return result
}

/** Updates the signed-in user's display name and returns the refreshed account settings. */
export async function saveAccountName(name: string) {
    return audited("profile.update", () => updateAccountName(name), { field: "name" })
}

/** Updates the signed-in user's name fields and optional date of birth (account owner only). */
export async function saveAccountProfileDetails(input: {
    firstName: string
    middleName?: string
    lastName: string
    dateOfBirth?: string
}) {
    return audited("profile.update", () => updateAccountProfileDetails(input), { field: "details" })
}

/** Updates the signed-in user's unique `@username` handle (account owner only). */
export async function saveAccountUsername(username: string) {
    return audited("profile.update", () => updateAccountUsername(username), { field: "username" })
}

/** Toggles the signed-in user's private profile flag (`User.isPrivate`), hiding profile videos and stats from other visitors when enabled. */
export async function saveAccountPrivacy(isPrivate: boolean) {
    return audited("profile.privacy_change", () => updateAccountPrivacy(isPrivate), { isPrivate: isPrivate === true })
}

/** Sends a verification code to the signed-in user's current email to begin a two-step email change. */
export async function requestCurrentEmailCode() {
    return audited("profile.code_sent", () => sendCurrentEmailCode(), { purpose: "current_email" })
}

/** Verifies the code sent to the signed-in user's current email so they can enter a new address. */
export async function confirmCurrentEmailCode(code: string) {
    return audited("profile.code_verified", () => verifyCurrentEmailCode(code), { purpose: "current_email" })
}

/** Sends a verification code to the proposed new email address for the signed-in user. */
export async function requestNewEmailCode(email: string) {
    return audited("profile.code_sent", () => sendNewEmailCode(email), { purpose: "new_email" })
}

/** Verifies the code sent to the new email address and completes the signed-in user's email change. */
export async function confirmNewEmailCode(code: string) {
    return audited("profile.email_change", () => verifyNewEmailCode(code))
}

/** Changes the signed-in user's email using their current password when email-change codes are disabled. */
export async function saveEmailWithPassword(email: string, currentPassword: string) {
    return audited("profile.email_change", () => updateEmailWithPassword(email, currentPassword))
}

/** Sends a verification code to the signed-in user's email to authorize a password change. */
export async function requestPasswordCode() {
    return audited("profile.code_sent", () => sendPasswordCode(), { purpose: "password" })
}

/** Verifies the emailed password-change code for the signed-in user. */
export async function confirmPasswordCode(code: string) {
    return audited("profile.code_verified", () => verifyPasswordCode(code), { purpose: "password" })
}

/** Saves a new password for the signed-in user after their password-change code has been verified. */
export async function savePasswordAfterCode(password: string, confirmation: string) {
    return audited("profile.password_change", () => updatePasswordAfterCode(password, confirmation))
}

/** Changes the signed-in user's password after checking their current password (used when password-change codes are disabled). */
export async function savePasswordWithCurrent(currentPassword: string, password: string, confirmation: string) {
    return audited("profile.password_change", () => updatePasswordWithCurrent(currentPassword, password, confirmation))
}

/** Resets the pending new-email step so the signed-in user can enter a different target address. */
export async function changeNewEmailAddress() {
    return run(() => restartNewEmail())
}

/** Cancels any in-progress email-change flow for the signed-in user. */
export async function abandonEmailChange() {
    return audited("profile.change_cancelled", () => cancelEmailChange(), { change: "email" })
}

/** Cancels any in-progress password-change flow for the signed-in user. */
export async function abandonPasswordReset() {
    return audited("profile.change_cancelled", () => cancelPasswordReset(), { change: "password" })
}

/**
 * Validates and saves a new avatar image for the signed-in user, updates `user.image` with a cache-busted URL,
 * and revalidates settings, profile, home, and landing pages.
 */
export async function uploadAccountAvatar(formData: FormData): Promise<{ ok: true; image: string } | { error: string }> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) {
        return { error: t("server.account.signInAvatar") }
    }

    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
        return { error: t("server.account.chooseImage") }
    }

    try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        await saveAvatarFile(actor.id, bytes)
        const image = ROUTES.avatar(actor.id, Date.now())
        const updated = await db.user.update({
            where: { id: actor.id },
            data: { image },
            select: { username: true },
        })
        revalidatePath(ROUTES.settings)
        revalidatePath(ROUTES.profile(updated.username))
        revalidatePath(ROUTES.home)
        revalidatePath(ROUTES.landing)
        await recordAuditLog({ scope: AuditScope.USER, action: "profile.update", actorId: actor.id, metadata: { field: "avatar" } })
        return { ok: true, image }
    } catch (error) {
        if (error instanceof Error) {
            const known = AVATAR_ERRORS[error.message]
            if (known) return { error: t(known) }
        }
        log.error("Avatar upload failed", { userId: actor.id, err: error })
        return { error: t("server.account.avatarUploadFailed") }
    }
}

/** Deletes the signed-in user's stored avatar files, clears `user.image`, and revalidates affected pages. */
export async function removeAccountAvatar(): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) {
        return { error: t("server.account.signInAvatar") }
    }

    try {
        await deleteAvatarFiles(actor.id)
        const updated = await db.user.update({
            where: { id: actor.id },
            data: { image: null },
            select: { username: true },
        })
        revalidatePath(ROUTES.settings)
        revalidatePath(ROUTES.profile(updated.username))
        revalidatePath(ROUTES.home)
        revalidatePath(ROUTES.landing)
        await recordAuditLog({ scope: AuditScope.USER, action: "profile.update", actorId: actor.id, metadata: { field: "avatar" } })
        return { ok: true }
    } catch (error) {
        log.error("Remove avatar failed", { err: error })
        return { error: t("server.account.avatarRemoveFailed") }
    }
}

/** Generates a new TOTP secret and provisioning URI for the signed-in user to begin authenticator app setup. */
export async function startTotpSetup() {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.account.signInSetup2fa") }
    const result = await beginTotpSetup(actor.id)
    if ("ok" in result) {
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "profile.two_factor_setup_start",
            actorId: actor.id,
            metadata: { method: "totp" },
        })
    }
    return result
}

/** Verifies the initial TOTP code to enable authenticator 2FA for the signed-in user and revalidates `/settings`. */
export async function verifyTotpSetup(code: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.account.signInSetup2fa") }
    const result = await confirmTotpSetup(actor.id, code)
    if ("ok" in result) {
        revalidatePath(ROUTES.settings)
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "profile.two_factor_change",
            actorId: actor.id,
            metadata: { method: "totp", enabled: true },
        })
    }
    return result
}

/** Disables TOTP 2FA for the signed-in user after verifying their current password and revalidates `/settings`. */
export async function turnOffTotp(currentPassword: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.account.signInUpdate2fa") }
    const result = await disableTotp(actor.id, currentPassword)
    if ("ok" in result) {
        revalidatePath(ROUTES.settings)
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "profile.two_factor_change",
            actorId: actor.id,
            metadata: { method: "totp", enabled: false },
        })
    }
    return result
}

/** Enables email-based 2FA for the signed-in user and revalidates `/settings`. */
export async function turnOnEmailTwoFactor() {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.account.signInUpdate2fa") }
    const result = await enableEmailTwoFactor(actor.id)
    if ("ok" in result) {
        revalidatePath(ROUTES.settings)
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "profile.two_factor_change",
            actorId: actor.id,
            metadata: { method: "email", enabled: true },
        })
    }
    return result
}

/** Disables email-based 2FA for the signed-in user after verifying their current password and revalidates `/settings`. */
export async function turnOffEmailTwoFactor(currentPassword: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.account.signInUpdate2fa") }
    const result = await disableEmailTwoFactor(actor.id, currentPassword)
    if ("ok" in result) {
        revalidatePath(ROUTES.settings)
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "profile.two_factor_change",
            actorId: actor.id,
            metadata: { method: "email", enabled: false },
        })
    }
    return result
}

/**
 * Verifies email/username + password credentials during sign-in and emails a one-time login 2FA code
 * if email 2FA is enabled on the account.
 */
export async function sendLoginEmailTwoFactorCode(identifier: string, password: string): Promise<{ ok: true } | { error: string }> {
    const { t } = await getServerTranslations()
    const raw = identifier.trim()
    if (!raw || !password) return { error: t("server.account.invalidCredentials") }
    const isUsername = raw.startsWith("@") || !raw.includes("@")
    const user = isUsername
        ? await db.user.findUnique({ where: { username: raw.replace(/^@/, "").toLowerCase() } })
        : await db.user.findUnique({ where: { email: raw.toLowerCase() } })
    const ip = viewerIp(await headers())
    const throttle = loginThrottleKeys(user?.id ?? null, raw, ip)
    if (await isLoginLocked(throttle)) return { error: t("login.error.tooMany") }
    if (!user?.hashedPassword || !(await bcrypt.compare(password, user.hashedPassword))) {
        await recordLoginFailure(throttle)
        if (user) {
            await recordAuditLog({
                scope: AuditScope.USER,
                action: "auth.login_failed",
                actorId: user.id,
                actorLabel: user.email ?? user.username,
                ip,
            })
        }
        return { error: t("server.account.invalidCredentials") }
    }
    if (isUserBanned(user)) return { error: t("login.error.banned") }
    if (!user.emailTwoFactorEnabled) {
        return { error: t("server.account.email2faNotEnabled") }
    }
    const sent = await sendLoginTwoFactorEmail(user.id)
    if ("ok" in sent) {
        await recordAuditLog({ scope: AuditScope.USER, action: "auth.two_factor_code_sent", actorId: user.id, ip })
    }
    return sent
}
