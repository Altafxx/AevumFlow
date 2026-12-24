"use client"
import { ROUTES } from "@/lib/routes"

import { requestPasswordResetAction } from "@/app/action/password-reset"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the `/forgot-password` form that requests a one-time reset link via `requestPasswordResetAction` without revealing account existence. */
export function ForgotPasswordForm() {
    const { t } = useI18n()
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
            toast.error(t("auth.forgot.sendFailed"))
        } finally {
            setPending(false)
        }
    }

    if (sent) {
        return (
            <div className="w-full max-w-md space-y-8">
                <div className="text-center">
                    <h1 className="text-4xl font-bold">{t("auth.checkEmail")}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {t("auth.forgot.sentBody")}
                    </p>
                </div>
                <p className="text-center text-sm text-gray-600">
                    <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                        {t("auth.backToSignIn")}
                    </Link>
                </p>
            </div>
        )
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h1 className="text-4xl font-bold">{t("auth.forgot.title")}</h1>
                <p className="mt-2 text-muted-foreground">
                    {t("auth.forgot.subtitle")}
                </p>
            </div>
            <form onSubmit={(event) => void submit(event)} className="space-y-4">
                <Input
                    type="email"
                    placeholder={t("auth.email")}
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                />
                <Button className="w-full" type="submit" disabled={pending || email.trim() === ""}>
                    {pending ? t("auth.sendingDots") : t("auth.forgot.submit")}
                </Button>
            </form>
            <p className="text-center text-sm text-gray-600">
                <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                    {t("auth.backToSignIn")}
                </Link>
            </p>
        </div>
    )
}
