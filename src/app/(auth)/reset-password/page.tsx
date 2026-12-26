import { ROUTES } from "@/lib/routes"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { getServerTranslations } from "@/lib/i18n/server"
import { previewPasswordResetToken } from "@/lib/password-reset"
import Link from "next/link"

export const dynamic = "force-dynamic"

const copy = {
    expired: {
        title: "auth.linkExpired",
        body: "auth.reset.expiredBody",
    },
    invalid: {
        title: "auth.linkInvalid",
        body: "auth.reset.invalidBody",
    },
} as const

/** Password reset completion page that validates the one-time token before showing the reset form. */
export default async function ResetPasswordPage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string }>
}) {
    const { token = "" } = await searchParams
    const status = token ? await previewPasswordResetToken(token) : "invalid"
    const { t } = await getServerTranslations()

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            {status === "valid" ? (
                <ResetPasswordForm token={token} />
            ) : (
                <div className="w-full max-w-md space-y-8">
                    <div className="text-center">
                        <h1 className="text-4xl font-bold">{t(copy[status].title)}</h1>
                        <p className="mt-2 text-muted-foreground">{t(copy[status].body)}</p>
                    </div>
                    <p className="text-center text-sm text-gray-600">
                        <Link href={ROUTES.forgotPassword} className="font-medium text-primary hover:underline">
                            {t("auth.reset.requestNew")}
                        </Link>
                    </p>
                </div>
            )}
        </main>
    )
}
