"use client"

import { createApiKey, revokeApiKey } from "@/app/action/api-key"
import type { ApiKeyRecord } from "@/lib/api-key"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Check, Copy, KeyRound } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

function formatWhen(iso: string | null) {
    if (!iso) return "Never"
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(iso))
}

export function ApiKeysManager({ initialKeys }: { initialKeys: ApiKeyRecord[] }) {
    const [keys, setKeys] = useState(initialKeys)
    const [name, setName] = useState("")
    const [secret, setSecret] = useState<string | null>(null)
    const [creating, setCreating] = useState(false)
    const [revokingId, setRevokingId] = useState<string | null>(null)
    const [copied, setCopied] = useState(false)

    const create = async () => {
        setCreating(true)
        try {
            const result = await createApiKey(name)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setKeys((current) => [result.apiKey, ...current.filter((key) => key.id !== result.apiKey.id)])
            setSecret(result.secret)
            setName("")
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

    const revoke = async (key: ApiKeyRecord) => {
        const confirmed = window.confirm(`Revoke “${key.name}”? Players using this key will lose access.`)
        if (!confirmed) return
        setRevokingId(key.id)
        try {
            const result = await revokeApiKey(key.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setKeys((current) => current.filter((item) => item.id !== key.id))
            toast.success("API key revoked")
        } catch {
            toast.error("Could not revoke the API key")
        } finally {
            setRevokingId(null)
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
                    as <span className="font-mono text-sm">?key=</span>.
                </p>
            </div>

            <form
                className="space-y-3 rounded-lg border p-4"
                onSubmit={(event) => {
                    event.preventDefault()
                    void create()
                }}
            >
                <div className="space-y-2">
                    <Label htmlFor="api-key-name">Key name</Label>
                    <Input
                        id="api-key-name"
                        value={name}
                        maxLength={60}
                        placeholder="Living room TV"
                        onChange={(event) => setName(event.target.value)}
                    />
                </div>
                <Button type="submit" disabled={creating || name.trim() === ""}>
                    {creating ? "Creating..." : "Create API key"}
                </Button>
            </form>

            {secret && (
                <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
                    <p className="text-sm font-medium">Copy this key now. It will not be shown again.</p>
                    <p className="text-sm text-muted-foreground">
                        Anyone with this key can watch the videos your account can watch. Treat it like a password.
                    </p>
                    <div className="flex items-center gap-2">
                        <Input readOnly value={secret} className="font-mono" aria-label="New API key" />
                        <Button type="button" variant="outline" onClick={() => void copySecret()}>
                            {copied ? <Check /> : <Copy />}
                            Copy
                        </Button>
                    </div>
                    <p className="break-all font-mono text-xs text-muted-foreground">?key={secret}</p>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setSecret(null)}>
                        Hide key
                    </Button>
                </div>
            )}

            {keys.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
                    <KeyRound className="text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">No API keys yet.</p>
                </div>
            ) : (
                <div className="divide-y rounded-lg border">
                    {keys.map((key) => (
                        <div key={key.id} className="flex items-center justify-between gap-4 p-4">
                            <div className="min-w-0">
                                <p className="font-medium">{key.name}</p>
                                <p className="truncate font-mono text-sm text-muted-foreground">{key.prefix}…</p>
                                <p className="text-xs text-muted-foreground">
                                    Created {formatWhen(key.createdAt)} · Used {key.useCount.toLocaleString()} times · Last used {formatWhen(key.lastUsedAt)}
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={revokingId === key.id}
                                onClick={() => void revoke(key)}
                            >
                                {revokingId === key.id ? "Revoking..." : "Revoke"}
                            </Button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
