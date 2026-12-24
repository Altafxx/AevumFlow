"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import {
    permanentlyDeleteVideo,
    restoreVideo,
    type TrashedVideoItem,
} from "@/app/action/video"
import { formatBytes } from "@/components/admin/v1/format"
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

/** Renders the `/trash` list for the current workspace with 30-day purge countdowns, restore actions, and permanent-delete confirmation dialogs. */
export function TrashList({
    workspaceName,
    videos,
}: {
    workspaceName: string
    videos: TrashedVideoItem[]
}) {
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const [confirmTarget, setConfirmTarget] = useState<TrashedVideoItem | null>(null)

    const onRestore = (video: TrashedVideoItem) => {
        startTransition(async () => {
            const result = await restoreVideo(video.id)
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
            const result = await permanentlyDeleteVideo(target.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setConfirmTarget(null)
            toast.success("Video permanently deleted")
            router.refresh()
        })
    }

    const totalBytes = videos.reduce((sum, video) => sum + video.storageBytes, 0)

    return (
        <div className="flex flex-col gap-8">
            <header>
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Trash</h1>
                <p className="mt-2 max-w-[65ch] text-muted-foreground">
                    Deleted videos in {workspaceName} stay here for {TRASH_RETENTION_DAYS} days before they are permanently removed.
                    {totalBytes > 0 ? ` Trashed videos still count toward storage (${formatBytes(totalBytes)}).` : ""}
                </p>
            </header>

            {videos.length === 0 ? (
                <div className="rounded-lg border border-dashed px-6 py-14 text-center">
                    <Trash2 className="mx-auto h-6 w-6 text-muted-foreground" aria-hidden />
                    <p className="mt-3 font-medium">Trash is empty</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Videos you delete will appear here for {TRASH_RETENTION_DAYS} days before permanent deletion.
                    </p>
                </div>
            ) : (
                <ul className="divide-y rounded-lg border">
                    {videos.map((video) => {
                        const days = daysUntilPurge(video.trashedAt)
                        return (
                            <li
                                key={video.id}
                                className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0">
                                    <p className="truncate font-medium">{video.title}</p>
                                    <p className="mt-0.5 text-sm text-muted-foreground">
                                        {video.filename}
                                        {video.folderName ? ` — ${video.folderName}` : ""}
                                        {video.ownerName ? ` — ${video.ownerName}` : ""}
                                    </p>
                                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                        <span className="inline-flex items-center gap-1.5 text-destructive">
                                            <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
                                            {days <= 0
                                                ? "Scheduled for permanent deletion"
                                                : days === 1
                                                    ? "Deletes permanently in 1 day"
                                                    : `Deletes permanently in ${days} days`}
                                        </span>
                                        <span className="tabular-nums">{formatBytes(video.storageBytes)}</span>
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={pending}
                                        onClick={() => onRestore(video)}
                                    >
                                        <RotateCcw className="h-4 w-4" aria-hidden />
                                        Restore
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
                            </li>
                        )
                    })}
                </ul>
            )}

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
        </div>
    )
}
