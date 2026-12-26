"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useI18n } from "@/components/i18n-provider"
import type { RevokeApiKeyAction } from "@/components/api-keys/api-key-helpers"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ApiKeyRecord } from "@/lib/api-key"

/** Renders a trash icon button and confirmation dialog that revokes an API key through `revokeKey`. */
export function ApiKeyRevokeButton({
    apiKey,
    onRevoked,
    revokeKey,
    title,
    revokedMessage,
    revokeFailedMessage,
}: {
    apiKey: ApiKeyRecord
    onRevoked: () => void
    revokeKey: RevokeApiKeyAction
    title: string
    revokedMessage: string
    revokeFailedMessage: string
}) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [revoking, setRevoking] = useState(false)

    const revoke = async () => {
        setRevoking(true)
        try {
            const result = await revokeKey(apiKey.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onRevoked()
            setOpen(false)
            toast.success(revokedMessage)
        } catch {
            toast.error(revokeFailedMessage)
        } finally {
            setRevoking(false)
        }
    }

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                aria-label={t("workspace.keys.revokeLabel", { name: apiKey.name })}
                onClick={() => setOpen(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        <DialogDescription>
                            {t("workspace.keys.revokeBody", { name: apiKey.name })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={revoking}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void revoke()} disabled={revoking}>
                            {revoking ? t("workspace.keys.revoking") : t("workspace.keys.revokeConfirm")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
