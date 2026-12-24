import { AuthShell } from "@/components/auth-shell"
import { LoginForm } from "@/components/login-form"
import { passwordResetAvailable } from "@/lib/password-reset"
import { Suspense } from "react"

export const dynamic = "force-dynamic"

/** Sign-in page; hides the forgot-password link when SMTP password reset is unavailable. */
export default async function Login() {
    const mailEnabled = await passwordResetAvailable()

    return (
        <AuthShell caption="Pick up where you left off." progress={62}>
            <Suspense fallback={null}>
                <LoginForm mailEnabled={mailEnabled} />
            </Suspense>
        </AuthShell>
    )
}
