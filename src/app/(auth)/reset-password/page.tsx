import { ROUTES } from "@/lib/routes"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { previewPasswordResetToken } from "@/lib/password-reset"
import Link from "next/link"

export const dynamic = "force-dynamic"

const copy = {
    expired: {
        title: "Link expired",
        body: "This reset link has expired. Request a new one.",
    },
    invalid: {
        title: "Link not valid",
        body: "This reset link is invalid or has already been used.",
    },
}

/** Password reset completion page that validates the one-time token before showing the reset form. */
export default async function ResetPasswordPage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string }>
}) {
    const { token = "" } = await searchParams
    const status = token ? await previewPasswordResetToken(token) : "invalid"

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            {status === "valid" ? (
                <ResetPasswordForm token={token} />
            ) : (
                <div className="w-full max-w-md space-y-8">
                    <div className="text-center">
                        <h1 className="text-4xl font-bold">{copy[status].title}</h1>
                        <p className="mt-2 text-muted-foreground">{copy[status].body}</p>
                    </div>
                    <p className="text-center text-sm text-gray-600">
                        <Link href={ROUTES.forgotPassword} className="font-medium text-primary hover:underline">
                            Request a new link
                        </Link>
                    </p>
                </div>
            )}
        </main>
    )
}
