"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { permanentlyDeleteAdminVideo, restoreAdminVideo } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { daysUntilPurge, TRASH_RETENTION_DAYS } from "@/lib/trash-retention"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1, type ResourceColumn } from "./resource-table"
import type { AdminVideo } from "./types"

/** Renders the Admin → Trash table with purge countdowns and super-admin restore (`restoreAdminVideo`) and permanent-delete (`permanentlyDeleteAdminVideo`) actions. */
export function TrashTableV1({
    videos,
    canManage,
}: {
    videos: AdminVideo[]
    canManage: boolean
}) {
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const [confirmTarget, setConfirmTarget] = useState<AdminVideo | null>(null)

    const onRestore = (video: AdminVideo) => {
        startTransition(async () => {
            const result = await restoreAdminVideo(video.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Video restored")
            router.refresh()
        })
    }

    const onDeleteForever = () => {
        if (!confirmTarget) return
        const target = confirmTarget
        startTransition(async () => {
            const result = await permanentlyDeleteAdminVideo(target.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setConfirmTarget(null)
            toast.success("Video permanently deleted")
            router.refresh()
        })
    }

    const columns: ResourceColumn<AdminVideo>[] = [
        {
            id: "title",
            header: "Title",
            sortValue: (video) => video.title,
            cell: (video) => <span className="block max-w-64 truncate font-medium">{video.title}</span>,
        },
        {
            id: "file",
            header: "File",
            sortValue: (video) => video.filename,
            cell: (video) => <span className="block max-w-48 truncate text-muted-foreground">{video.filename}</span>,
        },
        {
            id: "owner",
            header: "Owner",
            sortValue: (video) => video.ownerName,
            cell: (video) => displayName(video.ownerName),
        },
        {
            id: "trashed",
            header: "Trashed",
            className: "whitespace-nowrap",
            sortValue: (video) => (video.trashedAt ? Date.parse(video.trashedAt) : 0),
            cell: (video) => (video.trashedAt ? formatCreatedAt(video.trashedAt) : "—"),
        },
        {
            id: "deletesIn",
            header: "Deletes in",
            className: "whitespace-nowrap",
            sortValue: (video) => (video.trashedAt ? daysUntilPurge(video.trashedAt) : 0),
            cell: (video) => {
                const days = video.trashedAt ? daysUntilPurge(video.trashedAt) : 0
                return (
                    <span className="inline-flex items-center gap-1.5 text-destructive">
                        <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
                        {days <= 0 ? "Due now" : days === 1 ? "1 day" : `${days} days`}
                    </span>
                )
            },
        },
        ...(canManage
            ? [
                {
                    id: "actions",
                    header: "",
                    className: "w-28 text-right",
                    cell: (video: AdminVideo) => (
                        <div className="flex items-center justify-end gap-1">
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Restore ${video.title}`}
                                disabled={pending}
                                onClick={() => onRestore(video)}
                            >
                                <RotateCcw className="h-4 w-4" aria-hidden />
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-destructive hover:text-destructive"
                                aria-label={`Delete ${video.title} forever`}
                                disabled={pending}
                                onClick={() => setConfirmTarget(video)}
                            >
                                <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                        </div>
                    ),
                } satisfies ResourceColumn<AdminVideo>,
            ]
            : []),
    ]

    return (
        <>
            <ResourceTableV1
                rows={videos}
                columns={columns}
                getRowKey={(video) => video.id}
                initialSorting={[{ id: "trashed", desc: true }]}
                empty={{
                    title: "Trash is empty",
                    description: `Deleted videos stay here for ${TRASH_RETENTION_DAYS} days before they are permanently removed.`,
                    icon: Trash2,
                }}
            />

            <Dialog open={Boolean(confirmTarget)} onOpenChange={(open) => { if (!open) setConfirmTarget(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete forever?</DialogTitle>
                        <DialogDescription>
                            This permanently deletes &ldquo;{confirmTarget?.title}&rdquo; and its video files, thumbnails, and playback links. This cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmTarget(null)} disabled={pending}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={onDeleteForever} disabled={pending}>
                            {pending ? "Deleting…" : "Delete forever"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
