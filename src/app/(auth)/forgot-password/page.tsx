import { ROUTES } from "@/lib/routes"
import { ForgotPasswordForm } from "@/components/forgot-password-form"
import { getServerTranslations } from "@/lib/i18n/server"
import { passwordResetAvailable } from "@/lib/password-reset"
import Link from "next/link"

export const dynamic = "force-dynamic"

/** Password reset request page; shows the form only when SMTP password reset is available. */
export default async function ForgotPasswordPage() {
    const [available, { t }] = await Promise.all([passwordResetAvailable(), getServerTranslations()])

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            {available ? (
                <ForgotPasswordForm />
            ) : (
                <div className="w-full max-w-md space-y-8">
                    <div className="text-center">
                        <h1 className="text-4xl font-bold">{t("auth.forgot.unavailableTitle")}</h1>
                        <p className="mt-2 text-muted-foreground">
                            {t("auth.forgot.unavailableBody")}
                        </p>
                    </div>
                    <p className="text-center text-sm text-gray-600">
                        <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                            {t("auth.backToSignIn")}
                        </Link>
                    </p>
                </div>
            )}
        </main>
    )
}
