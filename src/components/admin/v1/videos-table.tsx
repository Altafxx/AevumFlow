import Link from "next/link"
import { Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AccessBadgeV1, VideoStatusBadgeV1 } from "./badges"
import { displayName, formatBytes, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminVideo } from "./types"

export function VideosTableV1({ videos }: { videos: AdminVideo[] }) {
    return (
        <ResourceTableV1
            rows={videos}
            getRowKey={(video) => video.id}
            empty={{
                title: "No videos",
                description: "Uploaded videos will show up here.",
                icon: Video,
            }}
            columns={[
                {
                    id: "title",
                    header: "Title",
                    cell: (video) => (
                        <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                            <Link href={`/${video.id}`} className="truncate">
                                {video.title}
                            </Link>
                        </Button>
                    ),
                },
                {
                    id: "file",
                    header: "File",
                    cell: (video) => (
                        <span className="block max-w-48 truncate text-muted-foreground">
                            {video.filename}
                        </span>
                    ),
                },
                {
                    id: "folder",
                    header: "Folder",
                    cell: (video) => displayName(video.folderName),
                },
                {
                    id: "owner",
                    header: "Owner",
                    cell: (video) => displayName(video.ownerName),
                },
                {
                    id: "views",
                    header: "Views",
                    cell: (video) => video.viewCount.toLocaleString(),
                },
                {
                    id: "storage",
                    header: "Storage",
                    className: "whitespace-nowrap",
                    cell: (video) => formatBytes(video.storageBytes),
                },
                {
                    id: "access",
                    header: "Access",
                    cell: (video) => <AccessBadgeV1 isPublic={video.isPublic} />,
                },
                {
                    id: "status",
                    header: "Status",
                    cell: (video) => (
                        <VideoStatusBadgeV1
                            isProcessing={video.isProcessing}
                            isReady={video.isReady}
                        />
                    ),
                },
                {
                    id: "added",
                    header: "Added",
                    className: "whitespace-nowrap",
                    cell: (video) => formatCreatedAt(video.createdAt),
                },
            ]}
        />
    )
}
