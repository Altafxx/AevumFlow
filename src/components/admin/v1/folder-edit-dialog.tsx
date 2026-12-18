"use client"

import { deleteAdminFolder, updateAdminFolder } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Pencil, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useState } from "react"
import { toast } from "sonner"
import type { AdminFolder } from "./types"

export function FolderEditDialog({ folder }: { folder: AdminFolder }) {
    const [open, setOpen] = useState(false)
    const [name, setName] = useState(folder.name)
    const [isPublic, setIsPublic] = useState(folder.isPublic)
    const [saving, setSaving] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)

    async function save() {
        try {
            setSaving(true)
            const result = await updateAdminFolder(folder.id, name, isPublic)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Folder updated")
            setOpen(false)
        } catch {
            toast.error("Could not update that folder")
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
                ? "Folder deleted. Its videos are now outside a folder."
                : "Folder deleted")
            setConfirmDelete(false)
        } catch {
            toast.error("Could not delete that folder")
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
                aria-label={`Edit ${folder.name}`}
                onClick={() => {
                    setName(folder.name)
                    setIsPublic(folder.isPublic)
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
                aria-label={`Delete ${folder.name}`}
                onClick={() => setConfirmDelete(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete this folder?</DialogTitle>
                        <DialogDescription>
                            {folder.videoCount > 0
                                ? `${folder.name} will be removed. Its ${folder.videoCount === 1 ? "video stays available and moves" : `${folder.videoCount} videos stay available and move`} outside the folder.`
                                : `${folder.name} will be removed.`}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void remove()} disabled={deleting}>
                            {deleting ? "Deleting…" : "Delete folder"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit folder</DialogTitle>
                        <DialogDescription>
                            Renaming a folder also updates its playback path.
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
                            <Label htmlFor={`folder-name-${folder.id}`}>Name</Label>
                            <Input id={`folder-name-${folder.id}`} value={name} onChange={(event) => setName(event.target.value)} />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                            <Label htmlFor={`folder-public-${folder.id}`}>Public</Label>
                            <Switch id={`folder-public-${folder.id}`} checked={isPublic} onCheckedChange={setIsPublic} />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
