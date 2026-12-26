import { ROUTES } from "@/lib/routes"
import { confirmEmailVerification } from "@/app/action/auth"
import { VerifySubmitButton } from "@/components/email-verification-controls"
import { previewVerificationToken } from "@/lib/email-verification"
import { getServerTranslations } from "@/lib/i18n/server"
import type { TranslationKey } from "@/lib/i18n/messages"
import Link from "next/link"

export const dynamic = "force-dynamic"

type VerificationStatus = "verified" | "expired" | "invalid" | "valid"

const copy: Record<Exclude<VerificationStatus, "valid">, { title: TranslationKey; body: TranslationKey }> = {
    verified: {
        title: "auth.verify.verifiedTitle",
        body: "auth.verify.verifiedBody",
    },
    expired: {
        title: "auth.linkExpired",
        body: "auth.verify.expiredBody",
    },
    invalid: {
        title: "auth.linkInvalid",
        body: "auth.verify.invalidBody",
    },
}

async function VerifyEmailScreen({
    status,
    token,
}: {
    status: VerificationStatus
    token?: string
}) {
    const { t } = await getServerTranslations()
    const message = status === "valid" ? null : copy[status]

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            <div className="w-full max-w-md space-y-8">
                <div className="text-center">
                    <h1 className="text-4xl font-bold">{t(message?.title ?? "auth.verify.title")}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {t(message?.body ?? "auth.verify.subtitle")}
                    </p>
                </div>

                {status === "valid" && token ? (
                    <form action={confirmEmailVerification} className="space-y-4">
                        <input type="hidden" name="token" value={token} />
                        <VerifySubmitButton />
                    </form>
                ) : null}

                <p className="text-center text-sm text-muted-foreground">
                    <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
                        {status === "verified" ? t("auth.signIn") : t("auth.backToSignIn")}
                    </Link>
                </p>
            </div>
        </main>
    )
}

/** Email verification page that previews a verification token or displays the verification outcome status. */
export default async function VerifyEmailPage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string; status?: string }>
}) {
    const { token = "", status = "" } = await searchParams

    if (status === "verified" || status === "expired" || status === "invalid") {
        return <VerifyEmailScreen status={status} />
    }

    const preview = token ? await previewVerificationToken(token) : "invalid"
    if (preview !== "valid") {
        return <VerifyEmailScreen status={preview} />
    }

    return <VerifyEmailScreen status="valid" token={token} />
}
