import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import Link from "next/link"
import { getServerSession } from "next-auth"
import { previewWorkspaceInvite } from "@/app/action/workspace-invites"
import { AcceptInviteButton } from "@/components/accept-invite-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { authOptions } from "@/lib/auth-options"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

/** Builds the invite page metadata with a localized title. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("auth.invite.metaTitle") }
}

/** Workspace invite acceptance page that validates the invite token and prompts signed-out visitors to sign in or register. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params
    const [session, invite, { t }] = await Promise.all([getServerSession(authOptions), previewWorkspaceInvite(token), getServerTranslations()])

    return (
        <main className="flex min-h-screen items-center justify-center px-4 py-24">
            <Card className="w-full max-w-md">
                {invite.status !== "valid" ? (
                    <CardHeader>
                        <CardTitle>{invite.status === "expired" ? t("auth.invite.expiredTitle") : t("auth.invite.invalidTitle")}</CardTitle>
                        <CardDescription>
                            {invite.status === "expired"
                                ? t("auth.invite.expiredBody")
                                : t("auth.invite.invalidBody")}
                        </CardDescription>
                    </CardHeader>
                ) : (
                    <>
                        <CardHeader>
                            <CardTitle>{t("auth.invite.join", { workspace: invite.workspaceName })}</CardTitle>
                            <CardDescription>
                                {t("auth.invite.invitedAs", { role: t(`auth.invite.role.${invite.role}`) })}
                                {invite.emailBound ? t("auth.invite.emailBound") : ""}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            {!session?.user ? (
                                <>
                                    <Button asChild>
                                        <Link href={ROUTES.loginFrom(ROUTES.invite(token))}>{t("auth.invite.signInToAccept")}</Link>
                                    </Button>
                                    <Button asChild variant="outline">
                                        <Link href={ROUTES.register}>{t("auth.createAccount")}</Link>
                                    </Button>
                                </>
                            ) : invite.alreadyMember ? (
                                <AcceptInviteButton token={token} label={t("auth.invite.openWorkspace")} />
                            ) : (
                                <AcceptInviteButton token={token} label={t("auth.invite.accept")} />
                            )}
                        </CardContent>
                    </>
                )}
            </Card>
        </main>
    )
}
