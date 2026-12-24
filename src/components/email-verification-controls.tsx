"use client"

import { resendVerificationEmail } from "@/app/action/auth"
import { Button } from "@/components/ui/button"
import { useFormStatus } from "react-dom"
import { useState } from "react"
import { toast } from "sonner"

/** Renders a button that resends the account email verification link via `resendVerificationEmail` and handles throttle feedback. */
export function ResendVerificationButton({ email }: { email: string }) {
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
                toast("A verification email was just sent. Wait a minute, then try again.")
                return
            }

            toast.success("Verification email sent")
        } catch {
            toast.error("Could not send the verification email")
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
            {isLoading ? "Sending..." : "Resend verification email"}
        </Button>
    )
}

/** Renders the submit button for the email verification confirmation form, disabling itself while the form action is pending. */
export function VerifySubmitButton() {
    const { pending } = useFormStatus()

    return (
        <Button className="w-full" type="submit" disabled={pending}>
            {pending ? "Verifying..." : "Verify email"}
        </Button>
    )
}
