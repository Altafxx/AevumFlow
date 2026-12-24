"use client"

import Link from "next/link"
import { FolderClosed, Lock, Upload, Video } from "lucide-react"
import { AccessBadgeV1, VideoStatusBadgeV1 } from "@/components/admin/v1/badges"
import { TagText } from "@/components/tags-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatFolderVisibility, type FolderVisibility } from "@/lib/folder-visibility"
import { ROUTES } from "@/lib/routes"
import type { VideoVisibility } from "@/lib/video-visibility"

export type WorkspaceVideoItem = {
    id: number
    publicId: string
    title: string
    visibility: VideoVisibility
    isProcessing: boolean
    isReady: boolean
    folderName: string | null
    ownerName: string | null
    tags: string[]
    createdAt: string
}

export type WorkspaceFolderItem = {
    id: number
    publicId: string
    name: string
    visibility: FolderVisibility
    videoCount: number
    memberCount: number
    locked: boolean
    createdAt: string
}

/** Renders the tabbed Videos & Folders panel for `/workspace/content`, respecting per-user video scope and folder access rules. */
export function WorkspaceContentSection({
    videos,
    folders,
}: {
    videos: WorkspaceVideoItem[]
    folders: WorkspaceFolderItem[]
}) {
    return (
        <Tabs defaultValue="videos" className="w-full border-t pt-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <TabsList>
                        <TabsTrigger value="videos" className="gap-2">
                            Videos
                            <Badge variant="secondary">{videos.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="folders" className="gap-2">
                            Folders
                            <Badge variant="secondary">{folders.length}</Badge>
                        </TabsTrigger>
                    </TabsList>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                            <Link href={ROUTES.folders}>
                                <FolderClosed />
                                Manage folders
                            </Link>
                        </Button>
                        <Button size="sm" asChild>
                            <Link href={ROUTES.upload}>
                                <Upload />
                                Upload
                            </Link>
                        </Button>
                    </div>
                </div>

                <TabsContent value="videos" className="mt-4">
                    {videos.length === 0 ? (
                        <div className="rounded-lg border px-5 py-8 text-center">
                            <Video className="mx-auto mb-2 size-6 text-muted-foreground" />
                            <p className="font-medium">No videos in this workspace yet</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Videos you can watch in this workspace will appear here.
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y rounded-lg border">
                            {videos.map((video) => (
                                <li key={video.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                                    <div className="min-w-0 flex-1">
                                        <Link
                                            href={ROUTES.video(video.publicId)}
                                            className="block truncate font-medium text-foreground underline-offset-4 hover:underline"
                                        >
                                            {video.title}
                                        </Link>
                                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                            {video.folderName ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <FolderClosed className="size-3" />
                                                    {video.folderName}
                                                </span>
                                            ) : null}
                                            {video.tags.length > 0 ? (
                                                <span className="inline-flex flex-wrap items-center gap-2">
                                                    {video.tags.slice(0, 3).map((tag) => (
                                                        <TagText key={tag} name={tag} />
                                                    ))}
                                                    {video.tags.length > 3 ? (
                                                        <span className="tabular-nums">+{video.tags.length - 3}</span>
                                                    ) : null}
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
                                        <AccessBadgeV1 visibility={video.visibility} />
                                        <VideoStatusBadgeV1 isProcessing={video.isProcessing} isReady={video.isReady} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </TabsContent>

                <TabsContent value="folders" className="mt-4">
                    {folders.length === 0 ? (
                        <div className="rounded-lg border px-5 py-8 text-center">
                            <FolderClosed className="mx-auto mb-2 size-6 text-muted-foreground" />
                            <p className="font-medium">No folders in this workspace yet</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Create folders to group videos and control who can open them.
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y rounded-lg border">
                            {folders.map((folder) => (
                                <li key={folder.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        {folder.locked ? (
                                            <Lock className="size-4 shrink-0 text-muted-foreground" aria-label="Locked folder" />
                                        ) : (
                                            <FolderClosed className="size-4 shrink-0 text-muted-foreground" />
                                        )}
                                        {folder.locked ? (
                                            <span className="truncate font-medium text-muted-foreground">{folder.name}</span>
                                        ) : (
                                            <Link
                                                href={ROUTES.folder(folder.publicId)}
                                                className="truncate font-medium text-foreground underline-offset-4 hover:underline"
                                            >
                                                {folder.name}
                                            </Link>
                                        )}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
                                        <span>{formatFolderVisibility(folder.visibility)}</span>
                                        <span className="tabular-nums">
                                            {folder.videoCount} {folder.videoCount === 1 ? "video" : "videos"}
                                        </span>
                                        <span className="tabular-nums">
                                            {folder.memberCount} {folder.memberCount === 1 ? "member" : "members"}
                                        </span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </TabsContent>
            </Tabs>
    )
}
