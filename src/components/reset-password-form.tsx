"use client"
import { ROUTES } from "@/lib/routes"

import { resetPasswordAction } from "@/app/action/password-reset"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the `/reset-password` form that submits a one-time reset token and new password via `resetPasswordAction`. */
export function ResetPasswordForm({ token }: { token: string }) {
    const router = useRouter()
    const [password, setPassword] = useState("")
    const [confirmation, setConfirmation] = useState("")
    const [pending, setPending] = useState(false)

    const submit = async (event: React.FormEvent) => {
        event.preventDefault()
        setPending(true)
        try {
            const result = await resetPasswordAction(token, password, confirmation)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Password updated. Sign in with the new password.")
            router.push(ROUTES.login)
        } catch {
            toast.error("Could not reset the password")
        } finally {
            setPending(false)
        }
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h1 className="text-4xl font-bold">Choose a new password</h1>
                <p className="mt-2 text-muted-foreground">
                    Use at least 8 characters. This link works once.
                </p>
            </div>
            <form method="post" onSubmit={(event) => void submit(event)} className="space-y-4">
                <Input
                    type="password"
                    placeholder="New password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                />
                <Input
                    type="password"
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    required
                />
                <Button className="w-full" type="submit" disabled={pending}>
                    {pending ? "Saving..." : "Save password"}
                </Button>
            </form>
            <p className="text-center text-sm text-gray-600">
                <Link href={ROUTES.forgotPassword} className="font-medium text-primary hover:underline">
                    Request a new link
                </Link>
            </p>
        </div>
    )
}
