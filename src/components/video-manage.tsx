"use client"
import { ROUTES } from "@/lib/routes"

import { deleteVideo, updateVideoDetails } from "@/app/action/video"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Pencil, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { ownerVideoSchema } from "@/lib/schemas/video"
import { zodError } from "@/lib/schemas/result"
import { formatTagsInput } from "@/lib/video-tags"

/** Renders edit and trash-delete icon buttons with dialogs on the video watch page, backed by `updateVideoDetails` and `deleteVideo`. */
export function VideoManage({
    videoId,
    title,
    description,
    tags,
    canUpdate,
    canDelete,
}: {
    videoId: number
    title: string
    description: string
    tags: string[]
    canUpdate: boolean
    canDelete: boolean
}) {
    const router = useRouter()
    const [editOpen, setEditOpen] = useState(false)
    const [nextTitle, setNextTitle] = useState(title)
    const [nextDescription, setNextDescription] = useState(description)
    const [nextTags, setNextTags] = useState(() => formatTagsInput(tags))
    const [isSaving, setIsSaving] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)

    if (!canUpdate && !canDelete) return null

    const openEdit = () => {
        setNextTitle(title)
        setNextDescription(description)
        setNextTags(formatTagsInput(tags))
        setEditOpen(true)
    }

    const save = async () => {
        const parsed = ownerVideoSchema.safeParse({ title: nextTitle, description: nextDescription, tags: nextTags })
        if (!parsed.success) {
            toast.error(zodError(parsed.error))
            return
        }
        try {
            setIsSaving(true)
            const result = await updateVideoDetails(videoId, parsed.data.title, parsed.data.description ?? undefined, parsed.data.tags ?? "")
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            setEditOpen(false)
            router.refresh()
        } finally {
            setIsSaving(false)
        }
    }

    const remove = async () => {
        try {
            setIsDeleting(true)
            const result = await deleteVideo(videoId)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            router.push(ROUTES.home)
            router.refresh()
        } finally {
            setIsDeleting(false)
            setConfirmDelete(false)
        }
    }

    return (
        <div className="flex shrink-0 items-center gap-1">
            {canUpdate && (
                <Button type="button" variant="ghost" size="icon" aria-label="Edit video details" onClick={openEdit}>
                    <Pencil className="h-4 w-4" />
                </Button>
            )}
            {canDelete && (
                <Button type="button" variant="ghost" size="icon" aria-label="Delete video" onClick={() => setConfirmDelete(true)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
            )}

            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit video details</DialogTitle>
                        <DialogDescription>Change the title and description people see on this page.</DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="video-title">Title</Label>
                            <Input
                                id="video-title"
                                value={nextTitle}
                                onChange={(event) => setNextTitle(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="video-description">Description</Label>
                            <Textarea
                                id="video-description"
                                rows={5}
                                value={nextDescription}
                                onChange={(event) => setNextDescription(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="video-tags">Tags</Label>
                            <Input
                                id="video-tags"
                                placeholder="#tutorial #demo"
                                value={nextTags}
                                onChange={(event) => setNextTags(event.target.value)}
                            />
                            <p className="text-xs text-muted-foreground">
                                Use #tags separated by spaces or commas (up to 10).
                            </p>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setEditOpen(false)} disabled={isSaving}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isSaving || !nextTitle.trim()}>
                                {isSaving ? "Saving…" : "Save changes"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Move to trash?</DialogTitle>
                        <DialogDescription>
                            {title} will be hidden from everyone and permanently deleted after 30 days. It still counts toward storage while in trash.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={isDeleting}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={remove} disabled={isDeleting}>
                            {isDeleting ? "Deleting…" : "Delete video"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
