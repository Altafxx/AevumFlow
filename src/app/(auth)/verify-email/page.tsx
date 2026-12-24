import { ROUTES } from "@/lib/routes"
import { confirmEmailVerification } from "@/app/action/auth"
import { VerifySubmitButton } from "@/components/email-verification-controls"
import { previewVerificationToken } from "@/lib/email-verification"
import Link from "next/link"

export const dynamic = "force-dynamic"

type VerificationStatus = "verified" | "expired" | "invalid" | "valid"

const copy: Record<Exclude<VerificationStatus, "valid">, { title: string; body: string }> = {
    verified: {
        title: "Email verified",
        body: "This account can sign in now.",
    },
    expired: {
        title: "Link expired",
        body: "This verification link has expired. Sign in with your password and send a new one.",
    },
    invalid: {
        title: "Link not valid",
        body: "This verification link is invalid or has already been used.",
    },
}

function VerifyEmailScreen({
    status,
    token,
}: {
    status: VerificationStatus
    token?: string
}) {
    const message = status === "valid" ? null : copy[status]

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            <div className="w-full max-w-md space-y-8">
                <div className="text-center">
                    <h1 className="text-4xl font-bold">{message?.title ?? "Verify your email"}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {message?.body ?? "Confirm this address to activate the account."}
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
                        {status === "verified" ? "Sign in" : "Back to sign in"}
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
