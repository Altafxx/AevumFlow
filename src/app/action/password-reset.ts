"use server"

import { requestPasswordReset, resetPasswordWithToken } from "@/lib/password-reset"

export async function requestPasswordResetAction(email: string) {
    return requestPasswordReset(email)
}

export async function resetPasswordAction(token: string, password: string, confirmation: string) {
    return resetPasswordWithToken(token, password, confirmation)
}
