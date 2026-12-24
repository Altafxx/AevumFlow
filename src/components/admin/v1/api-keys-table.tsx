"use client"

import { disableApiKey } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { KeyRound } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminApiKey } from "./types"

function keyStatus(apiKey: AdminApiKey) {
    if (apiKey.revokedAt) return "Disabled"
    if (apiKey.expiresAt && new Date(apiKey.expiresAt).getTime() <= Date.now()) return "Expired"
    return "Active"
}

/** Renders a disable button and confirmation dialog for revoking an API key via `disableApiKey`. */
function DisableApiKeyButton({ apiKey }: { apiKey: AdminApiKey }) {
    const [open, setOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    if (apiKey.revokedAt) return <span className="text-sm text-muted-foreground">Disabled</span>

    async function disable() {
        try {
            setSaving(true)
            const result = await disableApiKey(apiKey.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("API key disabled")
            setOpen(false)
        } catch {
            toast.error("Could not disable that API key")
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
                Disable
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Disable this API key?</DialogTitle>
                        <DialogDescription>
                            {apiKey.name} will stop working for playback. This cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void disable()} disabled={saving}>
                            {saving ? "Disabling…" : "Disable key"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** Renders the sortable API keys table used on statistics pages, with optional super-admin disable controls. */
export function ApiKeysTableV1({ apiKeys, canDisable }: { apiKeys: AdminApiKey[]; canDisable: boolean }) {
    return (
        <ResourceTableV1
            rows={apiKeys}
            getRowKey={(key) => key.id}
            initialSorting={[{ id: "uses", desc: true }]}
            empty={{
                title: "No API keys",
                description: "Keys created by accounts will show up here.",
                icon: KeyRound,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    sortValue: (key) => key.name,
                    cell: (key) => <span className="font-medium">{key.name}</span>,
                },
                {
                    id: "prefix",
                    header: "Key",
                    sortValue: (key) => key.prefix,
                    cell: (key) => <span className="font-mono text-muted-foreground">{key.prefix}…</span>,
                },
                {
                    id: "owner",
                    header: "Owner",
                    sortValue: (key) => key.ownerName,
                    cell: (key) => displayName(key.ownerName),
                },
                {
                    id: "uses",
                    header: "Uses",
                    sortValue: (key) => key.useCount,
                    cell: (key) => key.useCount.toLocaleString(),
                },
                {
                    id: "last",
                    header: "Last used",
                    className: "whitespace-nowrap",
                    sortValue: (key) => key.lastUsedAt,
                    cell: (key) => key.lastUsedAt ? formatCreatedAt(key.lastUsedAt) : "Never",
                },
                {
                    id: "expires",
                    header: "Expires",
                    className: "whitespace-nowrap",
                    sortValue: (key) => key.expiresAt,
                    cell: (key) => key.expiresAt ? formatCreatedAt(key.expiresAt) : "Does not expire",
                },
                {
                    id: "status",
                    header: "Status",
                    sortValue: (key) => keyStatus(key),
                    cell: (key) => keyStatus(key),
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
