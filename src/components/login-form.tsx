"use client"
import { ROUTES } from "@/lib/routes"

import { sendLoginEmailTwoFactorCode } from "@/app/action/account"
import { ResendVerificationButton } from "@/components/email-verification-controls"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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

export function LoginForm({ mailEnabled }: { mailEnabled: boolean }) {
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

            if (result?.error === "EMAIL_NOT_VERIFIED") {
                const entered = data.email.trim().toLowerCase()
                setUnverifiedEmail(entered.includes("@") ? entered : null)
                toast.error("Verify your email before signing in")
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
                    toast.info("We sent a 6-digit sign-in code to your email")
                }
                return
            }

            if (result?.error) {
                toast.error("Invalid credentials")
                return
            }

            window.location.assign(from)
        } catch {
            toast.error("Something went wrong")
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
                toast.error("Invalid or expired 6-digit code")
                return
            }

            if (result?.error) {
                toast.error("Could not complete sign in")
                return
            }

            window.location.assign(from)
        } catch {
            toast.error("Something went wrong")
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
            toast.success("Sign-in code sent to your email")
        } catch {
            toast.error("Could not send email code")
        } finally {
            setSendingEmailCode(false)
        }
    }

    if (twoFactor) {
        return (
            <div className="w-full max-w-md space-y-6">
                <div className="text-center">
                    <h1 className="text-3xl font-bold">Two-factor verification</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        {twoFactor.method === "EMAIL"
                            ? "Enter the 6-digit code sent to your email."
                            : "Enter the 6-digit code from your authenticator app."}
                    </p>
                </div>

                <form method="post" onSubmit={(event) => void onSubmitTwoFactor(event)} className="space-y-4">
                    <Input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        value={twoFactorCode}
                        onChange={(event) => setTwoFactorCode(event.target.value)}
                        className="text-center font-mono text-lg tracking-widest"
                        autoFocus
                    />
                    <Button className="w-full" type="submit" disabled={isLoading || twoFactorCode.trim().length < 6}>
                        {isLoading ? "Verifying…" : "Verify & sign in"}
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
                                {sendingEmailCode ? "Sending…" : "Use email code instead"}
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0"
                                onClick={() => setTwoFactor({ ...twoFactor, method: "TOTP" })}
                            >
                                Use authenticator app instead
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
                            {sendingEmailCode ? "Sending…" : "Resend email code"}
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
                        Back
                    </Button>
                </div>
            </div>
        )
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h1 className="text-4xl font-bold">Welcome back</h1>
                <p className="mt-2 text-gray-600">Please sign in to continue</p>
            </div>

            <form method="post" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <Input
                    type="text"
                    autoComplete="username"
                    placeholder="Email or username"
                    {...register("email", { required: true })}
                />
                <Input
                    type="password"
                    placeholder="Password"
                    {...register("password", { required: true })}
                />
                {mailEnabled ? (
                    <div className="text-right text-sm">
                        <Link href={ROUTES.forgotPassword} className="font-medium text-primary hover:underline">
                            Forgot password?
                        </Link>
                    </div>
                ) : null}
                <Button
                    className="w-full"
                    type="submit"
                    disabled={isLoading}
                >
                    Sign in
                </Button>
            </form>

            {unverifiedEmail ? (
                <div className="space-y-3 rounded-md border p-4">
                    <p className="text-sm text-muted-foreground">
                        Verify your email before signing in. We can send the link again.
                    </p>
                    <ResendVerificationButton email={unverifiedEmail} />
                </div>
            ) : null}

            <p className="text-center text-sm text-gray-600">
                Don&apos;t have an account?{" "}
                <Link href={ROUTES.register} className="font-medium text-primary hover:underline">
                    Sign up
                </Link>
            </p>
        </div>
    )
}
