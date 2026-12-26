"use client"

import { useState } from "react"
import { Pencil } from "lucide-react"
import { toast } from "sonner"
import { useI18n } from "@/components/i18n-provider"
import { defaultExpiryDate, toApiKeyWriteInput, type ApiKeyChanges, type ApiKeyFieldIds, type UpdateApiKeyAction } from "@/components/api-keys/api-key-helpers"
import { useLocalToday } from "@/components/api-keys/use-api-key-manager"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { ApiKeyRecord } from "@/lib/api-key"
import { expiryInstantFromDateInput, toDateInputValue } from "@/lib/api-key-expiry"
import { readApiKeyWrite } from "@/lib/schemas/api-key"

/** Renders an edit icon button and dialog for updating an API key's name, expiry, and allowed origin through `updateKey`. */
export function ApiKeyEditButton({
    apiKey,
    onSaved,
    updateKey,
    ids,
    title,
    validUntilHint,
    updatedMessage,
    updateFailedMessage,
}: {
    apiKey: ApiKeyRecord
    onSaved: (next: ApiKeyChanges) => void
    updateKey: UpdateApiKeyAction
    ids: ApiKeyFieldIds
    title: string
    validUntilHint: string
    updatedMessage: string
    updateFailedMessage: string
}) {
    const { t, locale } = useI18n()
    const today = useLocalToday()
    const [open, setOpen] = useState(false)
    const [name, setName] = useState(apiKey.name)
    const [allowedOrigin, setAllowedOrigin] = useState(apiKey.allowedOrigin ?? "")
    const [disableExpiry, setDisableExpiry] = useState(apiKey.expiresAt == null)
    const [expiresOn, setExpiresOn] = useState("")
    const [saving, setSaving] = useState(false)

    const openDialog = () => {
        setName(apiKey.name)
        setAllowedOrigin(apiKey.allowedOrigin ?? "")
        setDisableExpiry(apiKey.expiresAt == null)
        setExpiresOn(apiKey.expiresAt ? toDateInputValue(new Date(apiKey.expiresAt)) : defaultExpiryDate())
        setOpen(true)
    }

    const save = async () => {
        const expiresAt = disableExpiry ? null : expiryInstantFromDateInput(expiresOn)
        const parsed = readApiKeyWrite(name, { disableExpiry, expiresAt, allowedOrigin }, undefined, locale)
        if ("error" in parsed) {
            toast.error(parsed.error)
            return
        }
        setSaving(true)
        try {
            const result = await updateKey(apiKey.id, parsed.name, toApiKeyWriteInput(parsed))
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onSaved({ name: result.name, expiresAt: result.expiresAt, allowedOrigin: result.allowedOrigin })
            setOpen(false)
            toast.success(updatedMessage)
        } catch {
            toast.error(updateFailedMessage)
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
                aria-label={t("workspace.keys.editLabel", { name: apiKey.name })}
                onClick={openDialog}
            >
                <Pencil />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        <DialogDescription>
                            {t("workspace.keys.editDescription")}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={ids.name}>{t("workspace.keys.name")}</Label>
                            <Input
                                id={ids.name}
                                value={name}
                                maxLength={60}
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={ids.expiry}>{t("workspace.keys.expiryDate")}</Label>
                            <Input
                                id={ids.expiry}
                                type="date"
                                min={today}
                                value={expiresOn}
                                disabled={disableExpiry}
                                onChange={(event) => setExpiresOn(event.target.value)}
                            />
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor={ids.origin}>{t("workspace.keys.origin")}</Label>
                        <Input
                            id={ids.origin}
                            type="url"
                            value={allowedOrigin}
                            placeholder="https://example.com"
                            onChange={(event) => setAllowedOrigin(event.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">{t("workspace.keys.originHintShort")}</p>
                    </div>
                    <div className="flex items-start justify-between gap-6">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor={ids.disableExpiry}>{t("workspace.keys.disableExpiry")}</Label>
                            <p className="text-sm text-muted-foreground">{validUntilHint}</p>
                        </div>
                        <Switch
                            id={ids.disableExpiry}
                            checked={disableExpiry}
                            onCheckedChange={setDisableExpiry}
                        />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" onClick={() => void save()} disabled={saving}>
                            {saving ? t("workspace.keys.savingDots") : t("common.save")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
