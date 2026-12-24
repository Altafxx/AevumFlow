import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminDirectory } from "./types"
import { FolderVisibility } from "@/lib/folder-visibility"
import { VideoVisibility } from "@/lib/video-visibility"

/** Renders summary metric cards for total videos, folders, and users from the admin directory. */
export function SummaryCardsV1({ directory }: { directory: AdminDirectory }) {
    const processing = directory.videos.filter((video) => video.isProcessing).length
    const publicVideos = directory.videos.filter((video) => video.visibility === VideoVisibility.PUBLIC).length
    const foldersWith = (visibility: FolderVisibility) => directory.folders.filter((folder) => folder.visibility === visibility).length
    const cards = [
        {
            label: "Videos",
            value: directory.videos.length.toLocaleString(),
            detail: `${publicVideos} public, ${processing} processing`,
        },
        {
            label: "Folders",
            value: directory.folders.length.toLocaleString(),
            detail: `${foldersWith(FolderVisibility.WORKSPACE)} workspace wide, ${foldersWith(FolderVisibility.INVITATION)} invitation, ${foldersWith(FolderVisibility.PRIVATE)} private`,
        },
        {
            label: "Users",
            value: directory.users.length.toLocaleString(),
            detail: "Accounts that can sign in",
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
