"use server"

import { requestPasswordReset, resetPasswordWithToken } from "@/lib/password-reset"

/** Requests a one-time password-reset email when SMTP is enabled and configured, without revealing whether the email has an account. */
export async function requestPasswordResetAction(email: string) {
    return requestPasswordReset(email)
}

/** Validates a one-time reset token and updates the user's password if the new password and confirmation match. */
export async function resetPasswordAction(token: string, password: string, confirmation: string) {
    return resetPasswordWithToken(token, password, confirmation)
}
