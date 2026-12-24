"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

/** Renders a trash icon button with a destructive confirmation dialog for removing members or revoking invites. */
export function WorkspaceConfirmButton(props: {
    label: string
    title: string
    description: string
    confirmLabel: string
    onConfirm: () => Promise<boolean>
}) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [busy, setBusy] = useState(false)

    const confirm = async () => {
        setBusy(true)
        try {
            if (await props.onConfirm()) setOpen(false)
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                aria-label={props.label}
                onClick={() => setOpen(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{props.title}</DialogTitle>
                        <DialogDescription>{props.description}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void confirm()} disabled={busy}>
                            {props.confirmLabel}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
