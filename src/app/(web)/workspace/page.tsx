import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { fetchWorkspaceSettings } from "@/app/action/workspace"
import { WorkspaceManager } from "@/components/workspace-manager"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Workspace",
}

export default async function WorkspacePage() {
    const settings = await fetchWorkspaceSettings()
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.workspace))

    return (
        <main className="flex flex-col min-h-screen py-24 px-4">
            <div className="max-w-3xl mx-auto w-full">
                <WorkspaceManager initial={settings} />
            </div>
        </main>
    )
}
