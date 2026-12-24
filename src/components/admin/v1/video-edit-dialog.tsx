"use client"

import { deleteAdminVideo, updateAdminVideo } from "@/app/action/admin-content"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Pencil, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { VisibilitySelect } from "@/components/visibility-select"
import { TagsField } from "@/components/tags-field"
import { Textarea } from "@/components/ui/textarea"
import { useState } from "react"
import { toast } from "sonner"
import { adminVideoSchema } from "@/lib/schemas/video"
import { zodError } from "@/lib/schemas/result"
import { formatTagsInput } from "@/lib/video-tags"
import type { AdminVideo } from "./types"

/** Renders super-admin edit and trash-delete icon buttons with dialogs for a video row, backed by `updateAdminVideo` and `deleteAdminVideo`. */
export function VideoEditDialog({ video }: { video: AdminVideo }) {
    const { t, locale } = useI18n()
    const [open, setOpen] = useState(false)
    const [title, setTitle] = useState(video.title)
    const [description, setDescription] = useState(video.description ?? "")
    const [tags, setTags] = useState(() => formatTagsInput(video.tags))
    const [visibility, setVisibility] = useState(video.visibility)
    const [saving, setSaving] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)

    async function save() {
        const parsed = adminVideoSchema.safeParse({ title, description, visibility, tags })
        if (!parsed.success) {
            toast.error(zodError(parsed.error, locale))
            return
        }
        try {
            setSaving(true)
            const result = await updateAdminVideo(video.id, parsed.data.title, parsed.data.description, parsed.data.visibility, parsed.data.tags ?? "")
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.videos.updated"))
            setOpen(false)
        } catch {
            toast.error(t("admin.videos.updateFailed"))
        } finally {
            setSaving(false)
        }
    }

    async function remove() {
        try {
            setDeleting(true)
            const result = await deleteAdminVideo(video.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.videos.deleted"))
            setConfirmDelete(false)
        } catch {
            toast.error(t("admin.videos.deleteFailed"))
        } finally {
            setDeleting(false)
        }
    }

    return (
        <div className="flex items-center justify-end gap-1">
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={t("admin.videos.editName", { title: video.title })}
                onClick={() => {
                    setTitle(video.title)
                    setDescription(video.description ?? "")
                    setTags(formatTagsInput(video.tags))
                    setVisibility(video.visibility)
                    setOpen(true)
                }}
            >
                <Pencil />
            </Button>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                aria-label={t("admin.videos.deleteName", { title: video.title })}
                onClick={() => setConfirmDelete(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.videos.trashTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.videos.trashBody", { title: video.title })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void remove()} disabled={deleting}>
                            {deleting ? t("admin.deleting") : t("admin.videos.deleteVideo")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.videos.editTitle")}</DialogTitle>
                        <DialogDescription>{t("admin.videos.editDescription")}</DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor={`video-title-${video.id}`}>{t("admin.videos.title")}</Label>
                            <Input id={`video-title-${video.id}`} value={title} onChange={(event) => setTitle(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor={`video-description-${video.id}`}>{t("admin.videos.description")}</Label>
                            <Textarea
                                id={`video-description-${video.id}`}
                                value={description}
                                onChange={(event) => setDescription(event.target.value)}
                            />
                        </div>
                        <TagsField
                            id={`video-tags-${video.id}`}
                            value={tags}
                            onChange={setTags}
                            description={description}
                        />
                        <div className="space-y-2">
                            <Label htmlFor={`video-visibility-${video.id}`}>{t("visibility.whoCanWatch")}</Label>
                            <VisibilitySelect
                                id={`video-visibility-${video.id}`}
                                value={visibility}
                                onChange={setVisibility}
                                inFolder={video.inFolder}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={saving}>{saving ? t("common.saving") : t("common.save")}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
