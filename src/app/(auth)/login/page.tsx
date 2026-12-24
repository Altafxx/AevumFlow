import { AuthShell } from "@/components/auth-shell"
import { LoginForm } from "@/components/login-form"
import { getServerTranslations } from "@/lib/i18n/server"
import { passwordResetAvailable } from "@/lib/password-reset"
import { Suspense } from "react"

export const dynamic = "force-dynamic"

/** Sign-in page; hides the forgot-password link when SMTP password reset is unavailable. */
export default async function Login() {
    const [mailEnabled, { t }] = await Promise.all([passwordResetAvailable(), getServerTranslations()])

    return (
        <AuthShell caption={t("login.caption")} progress={62}>
            <Suspense fallback={null}>
                <LoginForm mailEnabled={mailEnabled} />
            </Suspense>
        </AuthShell>
    )
}
