import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminDirectory } from "./types"

export function SummaryCardsV1({ directory }: { directory: AdminDirectory }) {
    const processing = directory.videos.filter((video) => video.isProcessing).length
    const privateFolders = directory.folders.filter((folder) => !folder.isPublic).length
    const cards = [
        {
            label: "Videos",
            value: directory.videos.length.toLocaleString(),
            detail: `${processing} processing`,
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
