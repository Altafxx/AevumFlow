"use client"
import { ROUTES } from "@/lib/routes"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResendVerificationButton } from "@/components/email-verification-controls"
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

export function LoginForm({ mailEnabled }: { mailEnabled: boolean }) {
    const searchParams = useSearchParams()
    const from = searchParams.get("from") || ROUTES.home
    const [isLoading, setIsLoading] = useState(false)
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)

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
