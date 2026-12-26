"use client"
import { ROUTES } from "@/lib/routes"

import { updateVideoDetails } from "@/app/action/video-edit"
import { deleteVideo } from "@/app/action/video-trash"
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
import { TagsField } from "@/components/tags-field"
import { useI18n } from "@/components/i18n-provider"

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
    const { t, locale } = useI18n()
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
            toast.error(zodError(parsed.error, locale))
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
                <Button type="button" variant="ghost" size="icon" aria-label={t("media.manage.edit")} onClick={openEdit}>
                    <Pencil className="h-4 w-4" />
                </Button>
            )}
            {canDelete && (
                <Button type="button" variant="ghost" size="icon" aria-label={t("media.manage.delete")} onClick={() => setConfirmDelete(true)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
            )}

            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("media.manage.edit")}</DialogTitle>
                        <DialogDescription>{t("media.manage.editDescription")}</DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="video-title">{t("upload.titleLabel")}</Label>
                            <Input
                                id="video-title"
                                value={nextTitle}
                                onChange={(event) => setNextTitle(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="video-description">{t("upload.descriptionLabel")}</Label>
                            <Textarea
                                id="video-description"
                                rows={5}
                                value={nextDescription}
                                onChange={(event) => setNextDescription(event.target.value)}
                            />
                        </div>
                        <TagsField
                            id="video-tags"
                            value={nextTags}
                            onChange={setNextTags}
                            description={nextDescription}
                        />
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setEditOpen(false)} disabled={isSaving}>
                                {t("common.cancel")}
                            </Button>
                            <Button type="submit" disabled={isSaving || !nextTitle.trim()}>
                                {isSaving ? t("common.saving") : t("media.saveChanges")}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("media.manage.trashTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("media.manage.trashBody", { title })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={isDeleting}>
                            {t("common.cancel")}
                        </Button>
                        <Button variant="destructive" onClick={remove} disabled={isDeleting}>
                            {isDeleting ? t("media.deleting") : t("media.manage.delete")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
