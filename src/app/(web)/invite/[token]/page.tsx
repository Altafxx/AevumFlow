import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import Link from "next/link"
import { getServerSession } from "next-auth"
import { previewWorkspaceInvite } from "@/app/action/workspace"
import { AcceptInviteButton } from "@/components/accept-invite-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { authOptions } from "@/lib/auth-options"
import { formatWorkspaceRole } from "@/lib/workspace-roles"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Workspace invite",
}

/** Workspace invite acceptance page that validates the invite token and prompts signed-out visitors to sign in or register. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params
    const [session, invite] = await Promise.all([getServerSession(authOptions), previewWorkspaceInvite(token)])

    return (
        <main className="flex min-h-screen items-center justify-center px-4 py-24">
            <Card className="w-full max-w-md">
                {invite.status !== "valid" ? (
                    <CardHeader>
                        <CardTitle>{invite.status === "expired" ? "This invite has expired" : "This invite is not valid"}</CardTitle>
                        <CardDescription>
                            {invite.status === "expired"
                                ? "Ask the person who invited you for a new link."
                                : "It may have been revoked or already used. Ask the person who invited you for a new link."}
                        </CardDescription>
                    </CardHeader>
                ) : (
                    <>
                        <CardHeader>
                            <CardTitle>Join {invite.workspaceName}</CardTitle>
                            <CardDescription>
                                You&apos;re invited as {formatWorkspaceRole(invite.role).toLowerCase()}.
                                {invite.emailBound ? " This invite only works for the email address it was sent to." : ""}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            {!session?.user ? (
                                <>
                                    <Button asChild>
                                        <Link href={ROUTES.loginFrom(ROUTES.invite(token))}>Sign in to accept</Link>
                                    </Button>
                                    <Button asChild variant="outline">
                                        <Link href={ROUTES.register}>Create an account</Link>
                                    </Button>
                                </>
                            ) : invite.alreadyMember ? (
                                <AcceptInviteButton token={token} label="Open workspace" />
                            ) : (
                                <AcceptInviteButton token={token} label="Accept invite" />
                            )}
                        </CardContent>
                    </>
                )}
            </Card>
        </main>
    )
}
