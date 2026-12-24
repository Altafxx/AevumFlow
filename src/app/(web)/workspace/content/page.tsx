import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Settings, Upload } from "lucide-react"
import { fetchWorkspaceSettings } from "@/app/action/workspace"
import { WorkspaceContentSection } from "@/components/workspace-content-section"
import { Button } from "@/components/ui/button"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Workspace videos & folders",
}

/** Dedicated page listing the current workspace's videos and folders that the signed-in user can access. */
export default async function WorkspaceContentPage() {
    const settings = await fetchWorkspaceSettings()
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.workspaceContent))

    return (
        <main className="relative isolate mx-auto flex w-full max-w-6xl flex-col gap-10 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                    <h1 className="break-words text-3xl sm:truncate font-bold tracking-tight sm:text-4xl">{settings.workspace.name}</h1>
                    <p className="mt-2 text-muted-foreground">
                        Every video you can watch in this workspace, by folder.
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button variant="outline" asChild>
                        <Link href={ROUTES.workspace}>
                            <Settings />
                            Settings
                        </Link>
                    </Button>
                    <Button asChild>
                        <Link href={ROUTES.upload}>
                            <Upload />
                            Upload
                        </Link>
                    </Button>
                </div>
            </header>

            <WorkspaceContentSection videos={settings.videos} folders={settings.folders} />
        </main>
    )
}
