"use client"

import { updateAdminFolder } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Pencil } from "lucide-react"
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

    return (
        <>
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
        </>
    )
}
