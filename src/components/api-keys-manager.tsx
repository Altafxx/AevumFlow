"use client"

import { createApiKey, revokeApiKey, updateApiKey } from "@/app/action/api-key"
import { defaultApiKeyExpiry, expiryInstantFromDateInput, toDateInputValue } from "@/lib/api-key-expiry"
import { readApiKeyWrite } from "@/lib/schemas/api-key"
import type { ApiKeyRecord } from "@/lib/api-key"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Check, Copy, KeyRound, Pencil, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

function defaultExpiryDate() {
    return toDateInputValue(defaultApiKeyExpiry())
}

function formatWhen(iso: string | null) {
    if (!iso) return "Never"
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(iso))
}

function expiryLabel(key: ApiKeyRecord) {
    if (!key.expiresAt) return "Does not expire"
    if (new Date(key.expiresAt).getTime() <= Date.now()) return `Expired ${formatWhen(key.expiresAt)}`
    return `Expires ${formatWhen(key.expiresAt)}`
}

function EditApiKeyButton({
    apiKey,
    onSaved,
}: {
    apiKey: ApiKeyRecord
    onSaved: (next: { name: string; expiresAt: string | null }) => void
}) {
    const [open, setOpen] = useState(false)
    const [name, setName] = useState(apiKey.name)
    const [disableExpiry, setDisableExpiry] = useState(apiKey.expiresAt == null)
    const [expiresOn, setExpiresOn] = useState(defaultExpiryDate)
    const [saving, setSaving] = useState(false)

    const openDialog = () => {
        setName(apiKey.name)
        setDisableExpiry(apiKey.expiresAt == null)
        setExpiresOn(apiKey.expiresAt ? toDateInputValue(new Date(apiKey.expiresAt)) : defaultExpiryDate())
        setOpen(true)
    }

    const save = async () => {
        const expiresAt = disableExpiry ? null : expiryInstantFromDateInput(expiresOn)
        const parsed = readApiKeyWrite(name, { disableExpiry, expiresAt })
        if ("error" in parsed) {
            toast.error(parsed.error)
            return
        }
        setSaving(true)
        try {
            const result = await updateApiKey(apiKey.id, parsed.name, {
                disableExpiry: parsed.expiresAt == null,
                expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
            })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onSaved({ name: result.name, expiresAt: result.expiresAt })
            setOpen(false)
            toast.success("API key updated")
        } catch {
            toast.error("Could not update the API key")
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
                aria-label={`Edit ${apiKey.name}`}
                onClick={openDialog}
            >
                <Pencil />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit API key</DialogTitle>
                        <DialogDescription>
                            Change the name or when this key stops working.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={`name-${apiKey.id}`}>Key name</Label>
                            <Input
                                id={`name-${apiKey.id}`}
                                value={name}
                                maxLength={60}
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={`expiry-${apiKey.id}`}>Expiry date</Label>
                            <Input
                                id={`expiry-${apiKey.id}`}
                                type="date"
                                min={toDateInputValue(new Date())}
                                value={expiresOn}
                                disabled={disableExpiry}
                                onChange={(event) => setExpiresOn(event.target.value)}
                            />
                        </div>
                    </div>
                    <div className="flex items-start justify-between gap-6">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor={`disable-expiry-${apiKey.id}`}>Disable expiry</Label>
                            <p className="text-sm text-muted-foreground">The key stays valid until you revoke it.</p>
                        </div>
                        <Switch
                            id={`disable-expiry-${apiKey.id}`}
                            checked={disableExpiry}
                            onCheckedChange={setDisableExpiry}
                        />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="button" onClick={() => void save()} disabled={saving}>
                            {saving ? "Saving..." : "Save"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

function RevokeApiKeyButton({ apiKey, onRevoked }: { apiKey: ApiKeyRecord; onRevoked: () => void }) {
    const [open, setOpen] = useState(false)
    const [revoking, setRevoking] = useState(false)

    const revoke = async () => {
        setRevoking(true)
        try {
            const result = await revokeApiKey(apiKey.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onRevoked()
            setOpen(false)
            toast.success("API key revoked")
        } catch {
            toast.error("Could not revoke the API key")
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
                aria-label={`Revoke ${apiKey.name}`}
                onClick={() => setOpen(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Revoke this API key?</DialogTitle>
                        <DialogDescription>
                            {apiKey.name} will stop working for playback. This cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={revoking}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void revoke()} disabled={revoking}>
                            {revoking ? "Revoking..." : "Revoke key"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

export function ApiKeysManager({ initialKeys }: { initialKeys: ApiKeyRecord[] }) {
    const [keys, setKeys] = useState(initialKeys)
    const [name, setName] = useState("")
    const [disableExpiry, setDisableExpiry] = useState(false)
    const [expiresOn, setExpiresOn] = useState(defaultExpiryDate)
    const [secret, setSecret] = useState<string | null>(null)
    const [created, setCreated] = useState<ApiKeyRecord | null>(null)
    const [creating, setCreating] = useState(false)
    const [copied, setCopied] = useState(false)

    const create = async () => {
        const expiresAt = disableExpiry ? null : expiryInstantFromDateInput(expiresOn)
        const parsed = readApiKeyWrite(name, { disableExpiry, expiresAt })
        if ("error" in parsed) {
            toast.error(parsed.error)
            return
        }
        setCreating(true)
        try {
            const result = await createApiKey(parsed.name, {
                disableExpiry: parsed.expiresAt == null,
                expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
            })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setKeys((current) => [result.apiKey, ...current.filter((key) => key.id !== result.apiKey.id)])
            setSecret(result.secret)
            setCreated(result.apiKey)
            setName("")
            setDisableExpiry(false)
            setExpiresOn(defaultExpiryDate())
            setCopied(false)
            toast.success("API key created")
        } catch {
            toast.error("Could not create the API key")
        } finally {
            setCreating(false)
        }
    }

    const copySecret = async () => {
        if (!secret) return
        try {
            await navigator.clipboard.writeText(secret)
            setCopied(true)
            toast.success("API key copied")
            window.setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error("Could not copy the API key")
        }
    }

    return (
        <div className="space-y-8">
            <div className="space-y-2">
                <h1 className="text-3xl font-bold">API keys</h1>
                <p className="text-muted-foreground">
                    Create a key to play videos from a <span className="font-mono text-sm">master.m3u8</span> link in
                    VLC, QuickTime, or another player. The key acts as your account, so it can open any video you are
                    allowed to watch, including public videos when an admin requires a key. Add it to the playback URL
                    as <span className="font-mono text-sm">?key=</span>. A new key expires after 3 months. You can
                    choose another date or turn expiry off.
                </p>
            </div>

            <form
                onSubmit={(event) => {
                    event.preventDefault()
                    void create()
                }}
            >
                <Card>
                    <CardContent className="space-y-3 p-6">
                <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="api-key-name">Key name</Label>
                        <Input
                            id="api-key-name"
                            value={name}
                            maxLength={60}
                            placeholder="Living room TV"
                            onChange={(event) => setName(event.target.value)}
                        />
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="api-key-expiry">Expiry date</Label>
                        <Input
                            id="api-key-expiry"
                            type="date"
                            min={toDateInputValue(new Date())}
                            value={expiresOn}
                            disabled={disableExpiry}
                            onChange={(event) => setExpiresOn(event.target.value)}
                        />
                    </div>
                </div>
                <p className="text-sm text-muted-foreground">
                    The key stops working at the end of this day. The date starts at 3 months from today.
                </p>
                <div className="flex items-start justify-between gap-6">
                    <div className="space-y-1">
                        <Label htmlFor="disable-api-key-expiry">Disable expiry</Label>
                        <p className="text-sm text-muted-foreground">
                            {disableExpiry
                                ? "This key stays valid until you revoke it."
                                : "Turn this on to ignore the date."}
                        </p>
                    </div>
                    <Switch
                        id="disable-api-key-expiry"
                        checked={disableExpiry}
                        onCheckedChange={setDisableExpiry}
                    />
                </div>
                <Button type="submit" disabled={creating || name.trim() === ""}>
                    {creating ? "Creating..." : "Create API key"}
                </Button>
                    </CardContent>
                </Card>
            </form>

            {secret && (
                <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-6 shadow-sm">
                    <p className="text-sm font-medium">Copy this key now. It will not be shown again.</p>
                    <p className="text-sm text-muted-foreground">
                        Anyone with this key can watch the videos your account can watch. Treat it like a password.
                        {created?.expiresAt
                            ? ` It expires ${formatWhen(created.expiresAt)}.`
                            : " It does not expire."}
                    </p>
                    <div className="flex items-center gap-2">
                        <Input readOnly value={secret} className="font-mono" aria-label="New API key" />
                        <Button type="button" variant="outline" onClick={() => void copySecret()}>
                            {copied ? <Check /> : <Copy />}
                            Copy
                        </Button>
                    </div>
                    <p className="break-all font-mono text-xs text-muted-foreground">?key={secret}</p>
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setSecret(null); setCreated(null) }}>
                        Hide key
                    </Button>
                </div>
            )}

            {keys.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                        <KeyRound className="text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">No API keys yet.</p>
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <div className="divide-y">
                    {keys.map((key) => (
                        <div key={key.id} className="flex items-center justify-between gap-4 p-6">
                            <div className="min-w-0">
                                <p className="font-medium">{key.name}</p>
                                <p className="truncate font-mono text-sm text-muted-foreground">{key.prefix}…</p>
                                <p className="text-xs text-muted-foreground">
                                    Created {formatWhen(key.createdAt)} · {expiryLabel(key)} · Used {key.useCount.toLocaleString()} times · Last used {formatWhen(key.lastUsedAt)}
                                </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                <EditApiKeyButton
                                    apiKey={key}
                                    onSaved={(next) => {
                                        setKeys((current) => current.map((item) => item.id === key.id ? { ...item, ...next } : item))
                                    }}
                                />
                                <RevokeApiKeyButton
                                    apiKey={key}
                                    onRevoked={() => {
                                        setKeys((current) => current.filter((item) => item.id !== key.id))
                                    }}
                                />
                            </div>
                        </div>
                    ))}
                    </div>
                </Card>
            )}
        </div>
    )
}
