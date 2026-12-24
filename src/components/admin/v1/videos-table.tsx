"use client"

import Link from "next/link"
import { ROUTES } from "@/lib/routes"
import { Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AccessBadgeV1, VideoStatusBadgeV1 } from "./badges"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminVideo } from "./types"
import { VideoEditDialog } from "./video-edit-dialog"

/** Renders the sortable Admin → Videos table with access/status badges and optional super-admin edit/delete controls. */
export function VideosTableV1({ videos, canManage }: { videos: AdminVideo[]; canManage: boolean }) {
    return (
        <ResourceTableV1
            rows={videos}
            getRowKey={(video) => video.id}
            initialSorting={[{ id: "added", desc: true }]}
            empty={{
                title: "No videos",
                description: "Uploaded videos will show up here.",
                icon: Video,
            }}
            columns={[
                {
                    id: "title",
                    header: "Title",
                    sortValue: (video) => video.title,
                    cell: (video) => (
                        <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                            <Link href={ROUTES.video(video.publicId)} className="truncate">
                                {video.title}
                            </Link>
                        </Button>
                    ),
                },
                {
                    id: "file",
                    header: "File",
                    sortValue: (video) => video.filename,
                    cell: (video) => (
                        <span className="block max-w-48 truncate text-muted-foreground">
                            {video.filename}
                        </span>
                    ),
                },
                {
                    id: "folder",
                    header: "Folder",
                    sortValue: (video) => video.folderName,
                    cell: (video) => displayName(video.folderName),
                },
                {
                    id: "owner",
                    header: "Owner",
                    sortValue: (video) => video.ownerName,
                    cell: (video) => displayName(video.ownerName),
                },
                {
                    id: "access",
                    header: "Access",
                    sortValue: (video) => video.visibility,
                    cell: (video) => <AccessBadgeV1 visibility={video.visibility} />,
                },
                {
                    id: "status",
                    header: "Status",
                    sortValue: (video) => video.isProcessing ? "Processing" : video.isReady ? "Ready" : "Not ready",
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
                    sortValue: (video) => video.createdAt,
                    cell: (video) => formatCreatedAt(video.createdAt),
                },
                ...(canManage
                    ? [{
                        id: "edit",
                        header: "",
                        cell: (video: AdminVideo) => <VideoEditDialog video={video} />,
                    }]
                    : []),
            ]}
        />
    )
}
