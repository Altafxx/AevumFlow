"use client"

import { resendVerificationEmail } from "@/app/action/auth"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { useFormStatus } from "react-dom"
import { useState } from "react"
import { toast } from "sonner"

/** Renders a button that resends the account email verification link via `resendVerificationEmail` and handles throttle feedback. */
export function ResendVerificationButton({ email }: { email: string }) {
    const { t } = useI18n()
    const [isLoading, setIsLoading] = useState(false)

    const onClick = async () => {
        try {
            setIsLoading(true)
            const result = await resendVerificationEmail(email)

            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }

            if (result.throttled) {
                toast(t("auth.verify.throttled"))
                return
            }

            toast.success(t("auth.verify.sent"))
        } catch {
            toast.error(t("auth.verify.sendFailed"))
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={onClick}
            disabled={isLoading || !email}
        >
            {isLoading ? t("auth.sendingDots") : t("auth.verify.resend")}
        </Button>
    )
}

/** Renders the submit button for the email verification confirmation form, disabling itself while the form action is pending. */
export function VerifySubmitButton() {
    const { t } = useI18n()
    const { pending } = useFormStatus()

    return (
        <Button className="w-full" type="submit" disabled={pending}>
            {pending ? t("auth.verify.verifying") : t("auth.verify.submit")}
        </Button>
    )
}
