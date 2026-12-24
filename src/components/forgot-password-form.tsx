"use client"
import { ROUTES } from "@/lib/routes"

import { requestPasswordResetAction } from "@/app/action/password-reset"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the `/forgot-password` form that requests a one-time reset link via `requestPasswordResetAction` without revealing account existence. */
export function ForgotPasswordForm() {
    const [email, setEmail] = useState("")
    const [pending, setPending] = useState(false)
    const [sent, setSent] = useState(false)

    const submit = async (event: React.FormEvent) => {
        event.preventDefault()
        setPending(true)
        try {
            const result = await requestPasswordResetAction(email)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setSent(true)
        } catch {
            toast.error("Could not send the reset link")
        } finally {
            setPending(false)
        }
    }

    if (sent) {
        return (
            <div className="w-full max-w-md space-y-8">
                <div className="text-center">
                    <h1 className="text-4xl font-bold">Check your email</h1>
                    <p className="mt-2 text-muted-foreground">
                        If an account uses that email, we sent a reset link. It expires in 1 hour.
                    </p>
                </div>
                <p className="text-center text-sm text-gray-600">
                    <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                        Back to sign in
                    </Link>
                </p>
            </div>
        )
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h1 className="text-4xl font-bold">Forgot password</h1>
                <p className="mt-2 text-muted-foreground">
                    Enter the email on the account. We will send a link to choose a new password.
                </p>
            </div>
            <form onSubmit={(event) => void submit(event)} className="space-y-4">
                <Input
                    type="email"
                    placeholder="Email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                />
                <Button className="w-full" type="submit" disabled={pending || email.trim() === ""}>
                    {pending ? "Sending..." : "Send reset link"}
                </Button>
            </form>
            <p className="text-center text-sm text-gray-600">
                <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                    Back to sign in
                </Link>
            </p>
        </div>
    )
}
