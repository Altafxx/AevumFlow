"use client"

import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { ROUTES } from "@/lib/routes"
import { signOut } from "next-auth/react"
import Link from "next/link"
import { useState } from "react"

/** Renders the `/signout` confirmation card with the current user's summary and triggers NextAuth `signOut`. */
export function SignOutForm({
    name,
    username,
    email,
    image,
}: {
    name?: string | null
    username?: string | null
    email?: string | null
    image?: string | null
}) {
    const { t } = useI18n()
    const [isLoading, setIsLoading] = useState(false)

    const handleSignOut = async () => {
        setIsLoading(true)
        await signOut({ callbackUrl: ROUTES.login })
    }

    return (
        <div>
            <h1 className="text-3xl font-bold tracking-tight">{t("auth.signout.title")}</h1>
            <p className="mt-2 text-muted-foreground">
                {t("auth.signout.body")}
            </p>

            <div className="mt-8 flex items-center gap-3">
                <UserAvatar
                    name={name}
                    username={username}
                    image={image}
                    size="md"
                    className="ring-2 ring-[#F5A524] ring-offset-2 ring-offset-background"
                />
                <div className="min-w-0">
                    <p className="truncate font-medium">{name || username || email}</p>
                    <p className="truncate text-sm text-muted-foreground">
                        {username ? `@${username}` : email}
                    </p>
                </div>
            </div>

            <div className="mt-8 flex flex-col gap-3">
                <Button
                    type="button"
                    size="lg"
                    disabled={isLoading}
                    onClick={() => void handleSignOut()}
                >
                    {isLoading ? t("auth.signout.signingOut") : t("auth.signout.submit")}
                </Button>
                <Button asChild size="lg" variant="outline">
                    <Link href={ROUTES.home}>{t("auth.signout.stay")}</Link>
                </Button>
            </div>
        </div>
    )
}
