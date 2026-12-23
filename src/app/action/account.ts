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
import { getActor } from "@/lib/access"
import { deleteAvatarFiles, saveAvatarFile } from "@/lib/avatar-storage"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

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

type AccountResult = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

async function run(action: () => Promise<AccountResult>): Promise<AccountResult> {
    try {
        return await action()
    } catch (error) {
        log.error("Account update failed", { err: error })
        return { error: "Could not update the account" }
    }
}

export async function saveAccountName(name: string) {
    return run(() => updateAccountName(name))
}

export async function saveAccountProfileDetails(input: {
    firstName: string
    middleName?: string
    lastName: string
    dateOfBirth?: string
}) {
    return run(() => updateAccountProfileDetails(input))
}

export async function saveAccountUsername(username: string) {
    return run(() => updateAccountUsername(username))
}

export async function saveAccountPrivacy(isPrivate: boolean) {
    return run(() => updateAccountPrivacy(isPrivate))
}

export async function requestCurrentEmailCode() {
    return run(() => sendCurrentEmailCode())
}

export async function confirmCurrentEmailCode(code: string) {
    return run(() => verifyCurrentEmailCode(code))
}

export async function requestNewEmailCode(email: string) {
    return run(() => sendNewEmailCode(email))
}

export async function confirmNewEmailCode(code: string) {
    return run(() => verifyNewEmailCode(code))
}

export async function saveEmailWithPassword(email: string, currentPassword: string) {
    return run(() => updateEmailWithPassword(email, currentPassword))
}

export async function requestPasswordCode() {
    return run(() => sendPasswordCode())
}

export async function confirmPasswordCode(code: string) {
    return run(() => verifyPasswordCode(code))
}

export async function savePasswordAfterCode(password: string, confirmation: string) {
    return run(() => updatePasswordAfterCode(password, confirmation))
}

export async function savePasswordWithCurrent(currentPassword: string, password: string, confirmation: string) {
    return run(() => updatePasswordWithCurrent(currentPassword, password, confirmation))
}

export async function changeNewEmailAddress() {
    return run(() => restartNewEmail())
}

export async function abandonEmailChange() {
    return run(() => cancelEmailChange())
}

export async function abandonPasswordReset() {
    return run(() => cancelPasswordReset())
}

export async function uploadAccountAvatar(formData: FormData): Promise<{ ok: true; image: string } | { error: string }> {
    const actor = await getActor()
    if (!actor.id) {
        return { error: "Sign in to update your profile picture" }
    }

    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
        return { error: "Choose an image file to upload" }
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
        return { ok: true, image }
    } catch (error) {
        return { error: error instanceof Error ? error.message : "Could not upload profile picture" }
    }
}

export async function removeAccountAvatar(): Promise<{ ok: true } | { error: string }> {
    const actor = await getActor()
    if (!actor.id) {
        return { error: "Sign in to update your profile picture" }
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
        return { ok: true }
    } catch (error) {
        log.error("Remove avatar failed", { err: error })
        return { error: "Could not remove profile picture" }
    }
}

export async function startTotpSetup() {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to set up two-factor authentication" as const }
    return beginTotpSetup(actor.id)
}

export async function verifyTotpSetup(code: string) {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to set up two-factor authentication" as const }
    const result = await confirmTotpSetup(actor.id, code)
    if ("ok" in result) revalidatePath(ROUTES.settings)
    return result
}

export async function turnOffTotp(currentPassword: string) {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to update two-factor authentication" as const }
    const result = await disableTotp(actor.id, currentPassword)
    if ("ok" in result) revalidatePath(ROUTES.settings)
    return result
}

export async function turnOnEmailTwoFactor() {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to update two-factor authentication" as const }
    const result = await enableEmailTwoFactor(actor.id)
    if ("ok" in result) revalidatePath(ROUTES.settings)
    return result
}

export async function turnOffEmailTwoFactor(currentPassword: string) {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to update two-factor authentication" as const }
    const result = await disableEmailTwoFactor(actor.id, currentPassword)
    if ("ok" in result) revalidatePath(ROUTES.settings)
    return result
}

export async function sendLoginEmailTwoFactorCode(identifier: string, password: string): Promise<{ ok: true } | { error: string }> {
    const raw = identifier.trim()
    if (!raw || !password) return { error: "Invalid credentials" }
    const isUsername = raw.startsWith("@") || !raw.includes("@")
    const user = isUsername
        ? await db.user.findUnique({ where: { username: raw.replace(/^@/, "").toLowerCase() } })
        : await db.user.findUnique({ where: { email: raw.toLowerCase() } })
    if (!user?.hashedPassword || !(await bcrypt.compare(password, user.hashedPassword))) {
        return { error: "Invalid credentials" }
    }
    if (!user.emailTwoFactorEnabled) {
        return { error: "Email 2FA is not enabled for this account" }
    }
    return sendLoginTwoFactorEmail(user.id)
}
