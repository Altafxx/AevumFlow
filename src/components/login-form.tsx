"use client"
import { ROUTES } from "@/lib/routes"

import { sendLoginEmailTwoFactorCode } from "@/app/action/account"
import { useI18n } from "@/components/i18n-provider"
import { ResendVerificationButton } from "@/components/email-verification-controls"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { signIn } from "next-auth/react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

type FormData = {
    email: string
    password: string
}

type TwoFactorChallenge = {
    email: string
    password: string
    available: "TOTP" | "EMAIL" | "BOTH"
    method: "TOTP" | "EMAIL"
}

/** Renders the `/login` credentials sign-in form, handling unverified-email resends and TOTP/email 2FA challenges. */
export function LoginForm({ mailEnabled }: { mailEnabled: boolean }) {
    const { t } = useI18n()
    const searchParams = useSearchParams()
    const from = searchParams.get("from") || ROUTES.home
    const [isLoading, setIsLoading] = useState(false)
    const [sendingEmailCode, setSendingEmailCode] = useState(false)
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
    const [twoFactor, setTwoFactor] = useState<TwoFactorChallenge | null>(null)
    const [twoFactorCode, setTwoFactorCode] = useState("")

    const { register, handleSubmit } = useForm<FormData>()

    const onSubmit = async (data: FormData) => {
        try {
            setIsLoading(true)
            setUnverifiedEmail(null)
            const result = await signIn("credentials", {
                ...data,
                redirect: false,
            })

            if (result?.error === "ACCOUNT_BANNED") {
                toast.error(t("login.error.banned"))
                return
            }

            if (result?.error === "TOO_MANY_ATTEMPTS") {
                toast.error(t("login.error.tooMany"))
                return
            }

            if (result?.error === "EMAIL_NOT_VERIFIED") {
                const entered = data.email.trim().toLowerCase()
                setUnverifiedEmail(entered.includes("@") ? entered : null)
                toast.error(t("login.error.unverified"))
                return
            }

            if (result?.error?.startsWith("TWO_FACTOR_REQUIRED:")) {
                const available = result.error.split(":")[1] as "TOTP" | "EMAIL" | "BOTH"
                setTwoFactor({
                    email: data.email,
                    password: data.password,
                    available,
                    method: available === "EMAIL" ? "EMAIL" : "TOTP",
                })
                setTwoFactorCode("")
                if (available === "EMAIL") {
                    toast.info(t("login.codeSentInfo"))
                }
                return
            }

            if (result?.error) {
                toast.error(t("login.error.invalid"))
                return
            }

            window.location.assign(from)
        } catch {
            toast.error(t("common.somethingWrong"))
        } finally {
            setIsLoading(false)
        }
    }

    const onSubmitTwoFactor = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!twoFactor) return
        try {
            setIsLoading(true)
            const result = await signIn("credentials", {
                email: twoFactor.email,
                password: twoFactor.password,
                twoFactorCode: twoFactorCode.trim(),
                twoFactorMethod: twoFactor.method,
                redirect: false,
            })

            if (result?.error === "INVALID_TWO_FACTOR_CODE") {
                toast.error(t("login.error.invalidCode"))
                return
            }

            if (result?.error === "TOO_MANY_ATTEMPTS") {
                toast.error(t("login.error.tooMany"))
                return
            }

            if (result?.error) {
                toast.error(t("login.error.incomplete"))
                return
            }

            window.location.assign(from)
        } catch {
            toast.error(t("common.somethingWrong"))
        } finally {
            setIsLoading(false)
        }
    }

    const handleSendEmailCode = async () => {
        if (!twoFactor) return
        try {
            setSendingEmailCode(true)
            const result = await sendLoginEmailTwoFactorCode(twoFactor.email, twoFactor.password)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setTwoFactor({ ...twoFactor, method: "EMAIL" })
            toast.success(t("login.codeSent"))
        } catch {
            toast.error(t("login.error.sendCode"))
        } finally {
            setSendingEmailCode(false)
        }
    }

    if (twoFactor) {
        return (
            <div className="space-y-8">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">{t("login.code.title")}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {twoFactor.method === "EMAIL"
                            ? t("login.code.emailHint")
                            : t("login.code.totpHint")}
                    </p>
                </div>

                <form method="post" onSubmit={(event) => void onSubmitTwoFactor(event)} className="space-y-4">
                    <Label htmlFor="login-code" className="sr-only">{t("login.code.label")}</Label>
                    <Input
                        id="login-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        value={twoFactorCode}
                        onChange={(event) => setTwoFactorCode(event.target.value)}
                        className="h-12 text-center text-xl tabular-nums tracking-[0.5em]"
                        autoFocus
                    />
                    <Button className="w-full" size="lg" type="submit" disabled={isLoading || twoFactorCode.trim().length < 6}>
                        {isLoading ? t("common.verifying") : t("login.code.submit")}
                    </Button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    {twoFactor.available === "BOTH" ? (
                        twoFactor.method === "TOTP" ? (
                            <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0"
                                disabled={sendingEmailCode}
                                onClick={() => void handleSendEmailCode()}
                            >
                                {sendingEmailCode ? t("common.sending") : t("login.code.useEmail")}
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0"
                                onClick={() => setTwoFactor({ ...twoFactor, method: "TOTP" })}
                            >
                                {t("login.code.useTotp")}
                            </Button>
                        )
                    ) : twoFactor.method === "EMAIL" ? (
                        <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0"
                            disabled={sendingEmailCode}
                            onClick={() => void handleSendEmailCode()}
                        >
                            {sendingEmailCode ? t("common.sending") : t("login.code.resend")}
                        </Button>
                    ) : <span />}

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setTwoFactor(null)
                            setTwoFactorCode("")
                        }}
                    >
                        {t("common.back")}
                    </Button>
                </div>
            </div>
        )
    }

    return (
        <div>
            <h1 className="text-3xl font-bold tracking-tight">{t("login.title")}</h1>
            <p className="mt-2 text-muted-foreground">{t("login.subtitle")}</p>

            <form method="post" onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
                <div className="space-y-2">
                    <Label htmlFor="login-identifier">{t("login.identifier")}</Label>
                    <Input
                        id="login-identifier"
                        type="text"
                        autoComplete="username"
                        autoFocus
                        className="h-11"
                        {...register("email", { required: true })}
                    />
                </div>
                <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                        <Label htmlFor="login-password">{t("login.password")}</Label>
                        {mailEnabled ? (
                            <Link href={ROUTES.forgotPassword} className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {t("login.forgot")}
                            </Link>
                        ) : null}
                    </div>
                    <Input
                        id="login-password"
                        type="password"
                        autoComplete="current-password"
                        className="h-11"
                        {...register("password", { required: true })}
                    />
                </div>
                <Button
                    className="w-full"
                    size="lg"
                    type="submit"
                    disabled={isLoading}
                >
                    {isLoading ? t("login.submitting") : t("login.submit")}
                </Button>
            </form>

            {unverifiedEmail ? (
                <div className="mt-6 space-y-3 rounded-lg border p-4">
                    <p className="text-sm text-muted-foreground">
                        {t("login.unverifiedHint")}
                    </p>
                    <ResendVerificationButton email={unverifiedEmail} />
                </div>
            ) : null}

            <p className="mt-8 text-sm text-muted-foreground">
                {t("login.newHere")}{" "}
                <Link href={ROUTES.register} className="font-medium text-primary underline-offset-4 hover:underline">
                    {t("login.createAccount")}
                </Link>
            </p>
        </div>
    )
}
