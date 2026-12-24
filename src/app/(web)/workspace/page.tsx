import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { fetchWorkspaceSettings } from "@/app/action/workspace"
import { WorkspaceManager } from "@/components/workspace-manager"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Workspace",
}

/** Workspace settings page for managing members, invites, and workspace API keys; redirects unauthenticated visitors to `/login`. */
export default async function WorkspacePage() {
    const settings = await fetchWorkspaceSettings()
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.workspace))

    return (
        <main className="relative isolate mx-auto w-full max-w-5xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <WorkspaceManager initial={settings} />
        </main>
    )
}
