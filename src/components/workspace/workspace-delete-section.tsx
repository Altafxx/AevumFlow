"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteWorkspace } from "@/app/action/workspace-settings"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ROUTES } from "@/lib/routes"

/** Renders the danger-zone section whose dialog deletes the workspace once its exact name is typed. */
export function WorkspaceDeleteSection({ workspaceName }: { workspaceName: string }) {
    const router = useRouter()
    const { t } = useI18n()
    const [deleteOpen, setDeleteOpen] = useState(false)
    const [deleteConfirm, setDeleteConfirm] = useState("")
    const [deleting, setDeleting] = useState(false)

    const remove = async () => {
        setDeleting(true)
        try {
            const result = await deleteWorkspace(deleteConfirm)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            router.push(ROUTES.home)
            router.refresh()
        } finally {
            setDeleting(false)
        }
    }

    return (
        <SettingsSection
            title={t("workspace.delete.title")}
            tone="danger"
            description={t("workspace.delete.description", { workspace: workspaceName })}
        >
            <div>
                <Button
                    type="button"
                    variant="outline"
                    className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDeleteOpen(true)}
                >
                    <Trash2 />
                    {t("workspace.delete.title")}
                </Button>
                <Dialog
                    open={deleteOpen}
                    onOpenChange={(open) => {
                        setDeleteOpen(open)
                        if (!open) setDeleteConfirm("")
                    }}
                >
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{t("workspace.delete.dialogTitle", { workspace: workspaceName })}</DialogTitle>
                            <DialogDescription>
                                {t("workspace.delete.dialogBody")}
                            </DialogDescription>
                        </DialogHeader>
                        <Input
                            aria-label={t("workspace.delete.confirmLabel")}
                            value={deleteConfirm}
                            placeholder={workspaceName}
                            onChange={(event) => setDeleteConfirm(event.target.value)}
                        />
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                                {t("common.cancel")}
                            </Button>
                            <Button
                                type="button"
                                variant="destructive"
                                onClick={() => void remove()}
                                disabled={deleting || deleteConfirm.trim() !== workspaceName}
                            >
                                {deleting ? t("workspace.delete.deleting") : t("workspace.delete.title")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SettingsSection>
    )
}
