"use client"
import { ROUTES } from "@/lib/routes"

import { deleteVideo, updateVideoDetails } from "@/app/action/video"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { ownerVideoSchema } from "@/lib/schemas/video"
import { zodError } from "@/lib/schemas/result"

export function VideoManage({
    videoId,
    title,
    description,
    canUpdate,
    canDelete,
}: {
    videoId: number
    title: string
    description: string
    canUpdate: boolean
    canDelete: boolean
}) {
    const router = useRouter()
    const [nextTitle, setNextTitle] = useState(title)
    const [nextDescription, setNextDescription] = useState(description)
    const [isSaving, setIsSaving] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)

    if (!canUpdate && !canDelete) return null

    const save = async () => {
        const parsed = ownerVideoSchema.safeParse({ title: nextTitle, description: nextDescription })
        if (!parsed.success) {
            toast.error(zodError(parsed.error))
            return
        }
        try {
            setIsSaving(true)
            const result = await updateVideoDetails(videoId, parsed.data.title, parsed.data.description ?? undefined)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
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
        <Card className="border bg-card/50 backdrop-blur-xs">
            <CardHeader>
                <CardTitle>Video details</CardTitle>
                <CardDescription>Update the title and description, or remove the video.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                {canUpdate && (
                    <>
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
                                value={nextDescription}
                                onChange={(event) => setNextDescription(event.target.value)}
                            />
                        </div>
                        <Button type="button" onClick={save} disabled={isSaving} className="w-fit">
                            {isSaving ? "Saving" : "Save details"}
                        </Button>
                    </>
                )}
                {canDelete && (
                    <Button
                        type="button"
                        variant="destructive"
                        className="w-fit"
                        onClick={() => setConfirmDelete(true)}
                    >
                        Delete video
                    </Button>
                )}
            </CardContent>
            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete this video?</DialogTitle>
                        <DialogDescription>
                            This removes the video and its files. This cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={remove} disabled={isDeleting}>
                            {isDeleting ? "Deleting" : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    )
}
