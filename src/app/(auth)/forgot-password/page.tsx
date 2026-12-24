import { ROUTES } from "@/lib/routes"
import { ForgotPasswordForm } from "@/components/forgot-password-form"
import { passwordResetAvailable } from "@/lib/password-reset"
import Link from "next/link"

export const dynamic = "force-dynamic"

/** Password reset request page; shows the form only when SMTP password reset is available. */
export default async function ForgotPasswordPage() {
    const available = await passwordResetAvailable()

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            {available ? (
                <ForgotPasswordForm />
            ) : (
                <div className="w-full max-w-md space-y-8">
                    <div className="text-center">
                        <h1 className="text-4xl font-bold">Password reset is unavailable</h1>
                        <p className="mt-2 text-muted-foreground">
                            Email delivery is not available, so a reset link cannot be sent.
                        </p>
                    </div>
                    <p className="text-center text-sm text-gray-600">
                        <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                            Back to sign in
                        </Link>
                    </p>
                </div>
            )}
        </main>
    )
}
