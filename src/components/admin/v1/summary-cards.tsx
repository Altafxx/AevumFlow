"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useI18n } from "@/components/i18n-provider"
import type { AdminDirectory } from "./types"
import { FolderVisibility } from "@/lib/folder-visibility"
import { VideoVisibility } from "@/lib/video-visibility"

/** Renders summary metric cards for total videos, folders, and users from the admin directory. */
export function SummaryCardsV1({ directory }: { directory: AdminDirectory }) {
    const { t, locale } = useI18n()
    const processing = directory.videos.filter((video) => video.isProcessing).length
    const publicVideos = directory.videos.filter((video) => video.visibility === VideoVisibility.PUBLIC).length
    const foldersWith = (visibility: FolderVisibility) => directory.folders.filter((folder) => folder.visibility === visibility).length
    const cards = [
        {
            label: t("workspace.summary.videos"),
            value: directory.videos.length.toLocaleString(locale),
            detail: t("workspace.summary.videosDetail", { public: publicVideos, processing }),
        },
        {
            label: t("workspace.summary.folders"),
            value: directory.folders.length.toLocaleString(locale),
            detail: t("workspace.summary.foldersDetail", {
                workspace: foldersWith(FolderVisibility.WORKSPACE),
                invitation: foldersWith(FolderVisibility.INVITATION),
                private: foldersWith(FolderVisibility.PRIVATE),
            }),
        },
        {
            label: t("workspace.summary.users"),
            value: directory.users.length.toLocaleString(locale),
            detail: t("workspace.summary.usersDetail"),
        },
    ]

    return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {cards.map((card) => (
                <Card key={card.label}>
                    <CardHeader>
                        <CardDescription>{card.label}</CardDescription>
                        <CardTitle>{card.value}</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-sm text-muted-foreground">{card.detail}</p>
                    </CardContent>
                </Card>
            ))}
        </div>
    )
}
