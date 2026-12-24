"use client"

import { disableApiKey } from "@/app/action/admin-users"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { TranslationKey } from "@/lib/i18n/messages"
import { KeyRound } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminApiKey } from "./types"

function keyStatus(apiKey: AdminApiKey): TranslationKey {
    if (apiKey.revokedAt) return "admin.apiKeys.statusDisabled"
    if (apiKey.expiresAt && new Date(apiKey.expiresAt).getTime() <= Date.now()) return "admin.apiKeys.statusExpired"
    return "admin.apiKeys.statusActive"
}

/** Renders a disable button and confirmation dialog for revoking an API key via `disableApiKey`. */
function DisableApiKeyButton({ apiKey }: { apiKey: AdminApiKey }) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    if (apiKey.revokedAt) return <span className="text-sm text-muted-foreground">{t("admin.apiKeys.statusDisabled")}</span>

    async function disable() {
        try {
            setSaving(true)
            const result = await disableApiKey(apiKey.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.apiKeys.disabled"))
            setOpen(false)
        } catch {
            toast.error(t("admin.apiKeys.disableFailed"))
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
                {t("admin.apiKeys.disable")}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.apiKeys.disableTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.apiKeys.disableBody", { name: apiKey.name })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void disable()} disabled={saving}>
                            {saving ? t("admin.apiKeys.disabling") : t("admin.apiKeys.disableKey")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** Renders the sortable API keys table used on statistics pages, with optional super-admin disable controls. */
export function ApiKeysTableV1({ apiKeys, canDisable }: { apiKeys: AdminApiKey[]; canDisable: boolean }) {
    const { t, locale } = useI18n()
    return (
        <ResourceTableV1
            rows={apiKeys}
            getRowKey={(key) => key.id}
            initialSorting={[{ id: "uses", desc: true }]}
            empty={{
                title: t("admin.apiKeys.emptyTitle"),
                description: t("admin.apiKeys.emptyDescription"),
                icon: KeyRound,
            }}
            columns={[
                {
                    id: "name",
                    header: t("admin.col.name"),
                    sortValue: (key) => key.name,
                    cell: (key) => <span className="font-medium">{key.name}</span>,
                },
                {
                    id: "prefix",
                    header: t("admin.col.key"),
                    sortValue: (key) => key.prefix,
                    cell: (key) => <span className="font-mono text-muted-foreground">{key.prefix}…</span>,
                },
                {
                    id: "owner",
                    header: t("admin.col.owner"),
                    sortValue: (key) => key.ownerName,
                    cell: (key) => displayName(key.ownerName),
                },
                {
                    id: "uses",
                    header: t("admin.col.uses"),
                    sortValue: (key) => key.useCount,
                    cell: (key) => key.useCount.toLocaleString(locale),
                },
                {
                    id: "last",
                    header: t("admin.col.lastUsed"),
                    className: "whitespace-nowrap",
                    sortValue: (key) => key.lastUsedAt,
                    cell: (key) => key.lastUsedAt ? formatCreatedAt(key.lastUsedAt, locale) : t("admin.never"),
                },
                {
                    id: "expires",
                    header: t("admin.col.expires"),
                    className: "whitespace-nowrap",
                    sortValue: (key) => key.expiresAt,
                    cell: (key) => key.expiresAt ? formatCreatedAt(key.expiresAt, locale) : t("admin.apiKeys.doesNotExpire"),
                },
                {
                    id: "status",
                    header: t("admin.col.status"),
                    sortValue: (key) => t(keyStatus(key)),
                    cell: (key) => t(keyStatus(key)),
                },
                ...(canDisable
                    ? [{
                        id: "disable",
                        header: "",
                        cell: (key: AdminApiKey) => <DisableApiKeyButton apiKey={key} />,
                    }]
                    : []),
            ]}
        />
    )
}
