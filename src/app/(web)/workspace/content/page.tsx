import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Settings, Upload } from "lucide-react"
import { fetchWorkspaceSettings } from "@/app/action/workspace-settings"
import { WorkspaceContentSection } from "@/components/workspace-content-section"
import { VideoSearchBar } from "@/components/video-search-bar"
import { Button } from "@/components/ui/button"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"
import { parseVideoSearch, videoSearchQuery } from "@/lib/video-search"

export const dynamic = "force-dynamic"

/** Builds the workspace content page metadata with a title in the visitor's locale. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("media.content.title") }
}

/** Dedicated page listing the current workspace's videos and folders that the signed-in user can access, narrowed by the video search. */
export default async function WorkspaceContentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const settings = await fetchWorkspaceSettings(videoSearchQuery(parseVideoSearch(await searchParams)))
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.workspaceContent))
    const { t } = await getServerTranslations()

    return (
        <main className="relative isolate mx-auto flex w-full max-w-6xl flex-col gap-10 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                    <h1 className="break-words text-3xl sm:truncate font-bold tracking-tight sm:text-4xl">{settings.workspace.name}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {t("media.content.subtitle")}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button variant="outline" asChild>
                        <Link href={ROUTES.workspace}>
                            <Settings />
                            {t("menu.settings")}
                        </Link>
                    </Button>
                    <Button asChild>
                        <Link href={ROUTES.upload}>
                            <Upload />
                            {t("nav.upload")}
                        </Link>
                    </Button>
                </div>
            </header>

            <VideoSearchBar />
            <WorkspaceContentSection videos={settings.videos} folders={settings.folders} searching={settings.searching} />
        </main>
    )
}
