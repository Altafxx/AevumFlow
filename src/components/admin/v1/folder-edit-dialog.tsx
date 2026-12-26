"use client"

import { deleteAdminFolder, updateAdminFolder } from "@/app/action/admin-content"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Pencil, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useState } from "react"
import { toast } from "sonner"
import type { AdminFolder } from "./types"

/** Renders super-admin rename and delete icon buttons with dialogs for a folder row, backed by `updateAdminFolder` and `deleteAdminFolder`. */
export function FolderEditDialog({ folder }: { folder: AdminFolder }) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [name, setName] = useState(folder.name)
    const [saving, setSaving] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)

    async function save() {
        try {
            setSaving(true)
            const result = await updateAdminFolder(folder.id, name)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.folders.updated"))
            setOpen(false)
        } catch {
            toast.error(t("admin.folders.updateFailed"))
        } finally {
            setSaving(false)
        }
    }

    async function remove() {
        try {
            setDeleting(true)
            const result = await deleteAdminFolder(folder.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(folder.videoCount > 0
                ? t("admin.folders.deletedWithVideos")
                : t("admin.folders.deleted"))
            setConfirmDelete(false)
        } catch {
            toast.error(t("admin.folders.deleteFailed"))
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
                aria-label={t("admin.folders.editName", { name: folder.name })}
                onClick={() => {
                    setName(folder.name)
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
                aria-label={t("admin.folders.deleteName", { name: folder.name })}
                onClick={() => setConfirmDelete(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.folders.deleteTitle")}</DialogTitle>
                        <DialogDescription>
                            {folder.videoCount > 0
                                ? t(folder.videoCount === 1 ? "admin.folders.deleteBody.one" : "admin.folders.deleteBody.other", { name: folder.name, count: folder.videoCount })
                                : t("admin.folders.deleteBodyEmpty", { name: folder.name })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void remove()} disabled={deleting}>
                            {deleting ? t("admin.deleting") : t("admin.folders.deleteFolder")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.folders.editTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.folders.editDescription")}
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor={`folder-name-${folder.id}`}>{t("admin.folders.name")}</Label>
                            <Input id={`folder-name-${folder.id}`} value={name} onChange={(event) => setName(event.target.value)} />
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
