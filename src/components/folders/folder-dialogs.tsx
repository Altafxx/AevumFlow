"use client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { FolderVisibility } from "@/lib/folder-visibility"
import { useI18n } from "@/components/i18n-provider"
import type { FolderRow } from "@/components/folders/folder-people"
import { PrivacyChoice } from "@/components/folders/folder-privacy-choice"

/** New folder dialog with a name field and privacy choice; the parent owns the form state and submission. */
export function CreateFolderDialog({
    open,
    onOpenChange,
    name,
    onNameChange,
    visibility,
    onVisibilityChange,
    creating,
    onSubmit,
}: {
    open: boolean
    onOpenChange: (next: boolean) => void
    name: string
    onNameChange: (next: string) => void
    visibility: FolderVisibility
    onVisibilityChange: (next: FolderVisibility) => void
    creating: boolean
    onSubmit: () => void
}) {
    const { t } = useI18n()
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("upload.newFolder")}</DialogTitle>
                    <DialogDescription>
                        {t("media.folders.createDescription")}
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="space-y-5"
                    onSubmit={(event) => {
                        event.preventDefault()
                        onSubmit()
                    }}
                >
                    <div className="space-y-2">
                        <Label htmlFor="folder-name">{t("upload.folderDialog.name")}</Label>
                        <Input
                            id="folder-name"
                            value={name}
                            onChange={(e) => onNameChange(e.target.value)}
                            autoFocus
                        />
                    </div>
                    <div className="space-y-2">
                        <p className="text-sm font-medium">{t("media.folders.whoCanAccess")}</p>
                        <PrivacyChoice
                            name="folder-create-privacy"
                            value={visibility}
                            onChange={onVisibilityChange}
                        />
                    </div>
                    <DialogFooter>
                        <Button type="submit" disabled={creating || !name.trim()}>
                            {creating ? t("upload.folderDialog.creating") : t("upload.folderDialog.create")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/** Confirm dialog for deleting a folder. */
export function DeleteFolderDialog({
    folder,
    deleting,
    onCancel,
    onConfirm,
}: {
    folder: FolderRow | null
    deleting: boolean
    onCancel: () => void
    onConfirm: () => void
}) {
    const { t } = useI18n()
    return (
        <Dialog open={folder != null} onOpenChange={(next) => !next && onCancel()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("media.folders.deleteTitle")}</DialogTitle>
                    <DialogDescription>
                        {t("media.folders.deleteBody", { folder: folder?.name ?? "" })}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel} disabled={deleting}>{t("common.cancel")}</Button>
                    <Button variant="destructive" onClick={onConfirm} disabled={deleting}>
                        {deleting ? t("media.deleting") : t("media.folders.deleteConfirm")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
