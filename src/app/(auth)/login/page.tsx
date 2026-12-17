import { LoginForm } from "@/components/login-form"
import { passwordResetAvailable } from "@/lib/password-reset"
import { Suspense } from "react"

export const dynamic = "force-dynamic"

export default async function Login() {
    const mailEnabled = await passwordResetAvailable()

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            <Suspense fallback={<div>Loading...</div>}>
                <LoginForm mailEnabled={mailEnabled} />
            </Suspense>
        </main>
    )
}
