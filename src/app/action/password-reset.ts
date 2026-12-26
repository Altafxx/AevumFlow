"use server"

import { headers } from "next/headers"
import { takeActionSlot } from "@/lib/action-rate-limit"
import { getServerTranslations } from "@/lib/i18n/server"
import { requestPasswordReset, resetPasswordWithToken } from "@/lib/password-reset"
import { viewerIp } from "@/lib/viewer-ip"

/** Requests a one-time password-reset email when SMTP is enabled and configured, without revealing whether the email has an account. */
export async function requestPasswordResetAction(email: string) {
    const { t } = await getServerTranslations()
    if (!await takeActionSlot("passwordReset", viewerIp(await headers()))) return { error: t("server.common.tooManyRequests") }
    return requestPasswordReset(email)
}

/** Validates a one-time reset token and updates the user's password if the new password and confirmation match. */
export async function resetPasswordAction(token: string, password: string, confirmation: string) {
    return resetPasswordWithToken(token, password, confirmation)
}
