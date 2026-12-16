import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminDirectory } from "./types"
import { formatBytes } from "./format"

export function SummaryCardsV1({ directory }: { directory: AdminDirectory }) {
    const processing = directory.videos.filter((video) => video.isProcessing).length
    const privateFolders = directory.folders.filter((folder) => !folder.isPublic).length
    const views = directory.videos.reduce((total, video) => total + video.viewCount, 0)
    const storage = directory.videos.reduce((total, video) => total + video.storageBytes, 0)
    const cards = [
        {
            label: "Videos",
            value: directory.videos.length.toLocaleString(),
            detail: `${processing} processing`,
        },
        {
            label: "Views",
            value: views.toLocaleString(),
            detail: "Playback starts, counted again after 30 minutes",
        },
        {
            label: "Storage",
            value: formatBytes(storage),
            detail: "Video files, previews, and manifests",
        },
        {
            label: "Folders",
            value: directory.folders.length.toLocaleString(),
            detail: `${privateFolders} private`,
        },
        {
            label: "Users",
            value: directory.users.length.toLocaleString(),
            detail: "Accounts that can sign in",
        },
    ]

    return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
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
