"use server"

import {
    cancelEmailChange,
    cancelPasswordReset,
    sendCurrentEmailCode,
    sendNewEmailCode,
    sendPasswordCode,
    updateAccountName,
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

type AccountResult = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

async function run(action: () => Promise<AccountResult>): Promise<AccountResult> {
    try {
        return await action()
    } catch (error) {
        console.error("account update failed:", error instanceof Error ? error.message : error)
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
