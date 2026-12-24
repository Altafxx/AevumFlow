"use client"
import { ROUTES } from "@/lib/routes"

import { registerUser } from "@/app/action/auth"
import { ResendVerificationButton } from "@/components/email-verification-controls"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { registerSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"

type FormData = {
    email: string
    name: string
    password: string
}

/** Renders the `/register` sign-up form, calling `registerUser` and showing the email verification prompt when required. */
export function RegisterForm({
    requireVerification,
    mailEnabled,
}: {
    requireVerification: boolean
    mailEnabled: boolean
}) {
    const { t, locale } = useI18n()
    const router = useRouter()
    const [isLoading, setIsLoading] = useState(false)
    const [pendingEmail, setPendingEmail] = useState<string | null>(null)
    const { register, handleSubmit } = useForm<FormData>()

    const onSubmit = async (data: FormData) => {
        const parsed = registerSchema.safeParse(data)
        if (!parsed.success) {
            toast.error(zodError(parsed.error, locale))
            return
        }
        try {
            setIsLoading(true)
            const result = await registerUser(parsed.data.email, parsed.data.name, parsed.data.password)

            if ("error" in result) {
                toast.error(result.error)
                return
            }

            if (result.status === "created") {
                toast.success(t("auth.register.success"))
                router.push(ROUTES.login)
                return
            }

            setPendingEmail(result.email)
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("common.somethingWrong"))
        } finally {
            setIsLoading(false)
        }
    }

    if (pendingEmail) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-center p-24">
                <div className="w-full max-w-md space-y-8">
                    <div className="text-center">
                        <h1 className="text-4xl font-bold">{t("auth.checkEmail")}</h1>
                        <p className="mt-2 text-muted-foreground">
                            {t("auth.register.sentLinkBefore")}{" "}
                            <span className="break-all text-foreground">{pendingEmail}</span>
                            {t("auth.register.sentLinkAfter")}
                        </p>
                    </div>
                    <ResendVerificationButton email={pendingEmail} />
                    <p className="text-center text-sm text-muted-foreground">
                        <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                            {t("auth.backToSignIn")}
                        </Link>
                    </p>
                </div>
            </main>
        )
    }

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            <div className="w-full max-w-md space-y-8">
                <div className="text-center">
                    <h1 className="text-4xl font-bold">{t("auth.createAccount")}</h1>
                    <p className="mt-2 text-gray-600">{t("auth.register.subtitle")}</p>
                </div>

                <form method="post" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <Input
                        type="text"
                        placeholder={t("auth.register.name")}
                        {...register("name")}
                    />
                    <Input
                        type="email"
                        placeholder={t("auth.email")}
                        {...register("email")}
                    />
                    <Input
                        type="password"
                        placeholder={t("auth.password")}
                        {...register("password")}
                    />
                    <Button
                        className="w-full"
                        type="submit"
                        disabled={isLoading}
                    >
                        {t("auth.register.submit")}
                    </Button>
                </form>

                {requireVerification ? (
                    <p className="text-center text-sm text-muted-foreground">
                        {mailEnabled
                            ? t("auth.register.willEmail")
                            : t("auth.register.mailOff")}
                    </p>
                ) : null}

                <p className="text-center text-sm text-gray-600">
                    {t("auth.register.haveAccount")}{" "}
                    <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                        {t("auth.signIn")}
                    </Link>
                </p>
            </div>
        </main>
    )
}
