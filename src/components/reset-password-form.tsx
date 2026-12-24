"use client"
import { ROUTES } from "@/lib/routes"

import { resetPasswordAction } from "@/app/action/password-reset"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the `/reset-password` form that submits a one-time reset token and new password via `resetPasswordAction`. */
export function ResetPasswordForm({ token }: { token: string }) {
    const { t } = useI18n()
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
            toast.success(t("auth.reset.success"))
            router.push(ROUTES.login)
        } catch {
            toast.error(t("auth.reset.failed"))
        } finally {
            setPending(false)
        }
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h1 className="text-4xl font-bold">{t("auth.reset.title")}</h1>
                <p className="mt-2 text-muted-foreground">
                    {t("auth.reset.subtitle")}
                </p>
            </div>
            <form method="post" onSubmit={(event) => void submit(event)} className="space-y-4">
                <Input
                    type="password"
                    placeholder={t("auth.reset.newPassword")}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                />
                <Input
                    type="password"
                    placeholder={t("auth.confirmPassword")}
                    autoComplete="new-password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    required
                />
                <Button className="w-full" type="submit" disabled={pending}>
                    {pending ? t("auth.savingDots") : t("auth.reset.submit")}
                </Button>
            </form>
            <p className="text-center text-sm text-gray-600">
                <Link href={ROUTES.forgotPassword} className="font-medium text-primary hover:underline">
                    {t("auth.reset.requestNew")}
                </Link>
            </p>
        </div>
    )
}
