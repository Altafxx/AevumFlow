"use client"
import { ROUTES } from "@/lib/routes"

import { sendLoginEmailTwoFactorCode } from "@/app/action/account"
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
                toast.error("This account has been banned")
                return
            }

            if (result?.error === "TOO_MANY_ATTEMPTS") {
                toast.error("Too many failed sign-ins. Try again in 15 minutes.")
                return
            }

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

            if (result?.error === "TOO_MANY_ATTEMPTS") {
                toast.error("Too many failed sign-ins. Try again in 15 minutes.")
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
            <div className="space-y-8">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Enter your code</h1>
                    <p className="mt-2 text-muted-foreground">
                        {twoFactor.method === "EMAIL"
                            ? "We sent a 6-digit code to your email."
                            : "Open your authenticator app and enter the 6-digit code."}
                    </p>
                </div>

                <form method="post" onSubmit={(event) => void onSubmitTwoFactor(event)} className="space-y-4">
                    <Label htmlFor="login-code" className="sr-only">6-digit code</Label>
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
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
            <p className="mt-2 text-muted-foreground">Use your email or username.</p>

            <form method="post" onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
                <div className="space-y-2">
                    <Label htmlFor="login-identifier">Email or username</Label>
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
                        <Label htmlFor="login-password">Password</Label>
                        {mailEnabled ? (
                            <Link href={ROUTES.forgotPassword} className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                Forgot password?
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
                    {isLoading ? "Signing in…" : "Sign in"}
                </Button>
            </form>

            {unverifiedEmail ? (
                <div className="mt-6 space-y-3 rounded-lg border p-4">
                    <p className="text-sm text-muted-foreground">
                        Verify your email before signing in. We can send the link again.
                    </p>
                    <ResendVerificationButton email={unverifiedEmail} />
                </div>
            ) : null}

            <p className="mt-8 text-sm text-muted-foreground">
                New to AevumFlow?{" "}
                <Link href={ROUTES.register} className="font-medium text-primary underline-offset-4 hover:underline">
                    Create an account
                </Link>
            </p>
        </div>
    )
}
