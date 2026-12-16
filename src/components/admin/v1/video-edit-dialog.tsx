"use client"

import { updateAdminVideo } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Pencil } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useState } from "react"
import { toast } from "sonner"
import type { AdminVideo } from "./types"

export function VideoEditDialog({ video }: { video: AdminVideo }) {
    const [open, setOpen] = useState(false)
    const [title, setTitle] = useState(video.title)
    const [description, setDescription] = useState(video.description ?? "")
    const [isPublic, setIsPublic] = useState(video.isPublic)
    const [saving, setSaving] = useState(false)

    async function save() {
        try {
            setSaving(true)
            const result = await updateAdminVideo(video.id, title, description, isPublic)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Video updated")
            setOpen(false)
        } catch {
            toast.error("Could not update that video")
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Edit ${video.title}`}
                onClick={() => {
                    setTitle(video.title)
                    setDescription(video.description ?? "")
                    setIsPublic(video.isPublic)
                    setOpen(true)
                }}
            >
                <Pencil />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit video</DialogTitle>
                        <DialogDescription>Change the title, description, and who can open this video.</DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor={`video-title-${video.id}`}>Title</Label>
                            <Input id={`video-title-${video.id}`} value={title} onChange={(event) => setTitle(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor={`video-description-${video.id}`}>Description</Label>
                            <Textarea
                                id={`video-description-${video.id}`}
                                value={description}
                                onChange={(event) => setDescription(event.target.value)}
                            />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                            <Label htmlFor={`video-public-${video.id}`}>Public</Label>
                            <Switch id={`video-public-${video.id}`} checked={isPublic} onCheckedChange={setIsPublic} />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    )
}
