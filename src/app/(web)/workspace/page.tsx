import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { fetchWorkspaceSettings } from "@/app/action/workspace-settings"
import { WorkspaceManager } from "@/components/workspace-manager"
import { getServerTranslations } from "@/lib/i18n/server"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

/** Builds the localized page metadata for workspace settings. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("workspace.meta.title") }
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
