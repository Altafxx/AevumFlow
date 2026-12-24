"use client"

import { createWorkspaceApiKey, revokeWorkspaceApiKey, updateWorkspaceApiKey } from "@/app/action/api-key"
import { defaultApiKeyExpiry, expiryInstantFromDateInput, toDateInputValue } from "@/lib/api-key-expiry"
import { MAX_ACTIVE_API_KEYS, readApiKeyWrite } from "@/lib/schemas/api-key"
import type { ApiKeyRecord } from "@/lib/api-key"
import type { Locale } from "@/lib/i18n/messages"
import { relativeTimeLabel } from "@/lib/relative-time"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Check, Copy, KeyRound, Pencil, Trash2 } from "lucide-react"
import { useState, useSyncExternalStore } from "react"
import { toast } from "sonner"

type Translate = ReturnType<typeof useI18n>["t"]

const emptySubscribe = () => () => {}

function useLocalToday() {
    return useSyncExternalStore(emptySubscribe, () => toDateInputValue(new Date()), () => undefined)
}

function useDefaultExpiryDate() {
    return useSyncExternalStore(emptySubscribe, defaultExpiryDate, () => "")
}

function defaultExpiryDate() {
    return toDateInputValue(defaultApiKeyExpiry())
}

function formatWhen(iso: string | null, t: Translate, locale: Locale) {
    if (!iso) return t("workspace.keys.never")
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso))
}

function isExpired(key: ApiKeyRecord) {
    return key.expiresAt != null && new Date(key.expiresAt).getTime() <= Date.now()
}

function expiryLabel(key: ApiKeyRecord, t: Translate, locale: Locale) {
    if (!key.expiresAt) return t("workspace.keys.neverExpires")
    if (isExpired(key)) return t("workspace.keys.expired", { date: formatWhen(key.expiresAt, t, locale) })
    return t("workspace.keys.expires", { date: formatWhen(key.expiresAt, t, locale) })
}

/** Renders an edit icon button and dialog for updating a workspace API key's name, expiry, and allowed origin. */
function EditWorkspaceApiKeyButton({
    apiKey,
    onSaved,
}: {
    apiKey: ApiKeyRecord
    onSaved: (next: { name: string; expiresAt: string | null; allowedOrigin: string | null }) => void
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
            const result = await updateWorkspaceApiKey(apiKey.id, parsed.name, {
                disableExpiry: parsed.expiresAt == null,
                expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
                allowedOrigin: parsed.allowedOrigin,
            })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onSaved({ name: result.name, expiresAt: result.expiresAt, allowedOrigin: result.allowedOrigin })
            setOpen(false)
            toast.success(t("workspace.wsKeys.updated"))
        } catch {
            toast.error(t("workspace.wsKeys.updateFailed"))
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
                        <DialogTitle>{t("workspace.wsKeys.editTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("workspace.keys.editDescription")}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={`ws-key-name-${apiKey.id}`}>{t("workspace.keys.name")}</Label>
                            <Input
                                id={`ws-key-name-${apiKey.id}`}
                                value={name}
                                maxLength={60}
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={`ws-key-expiry-${apiKey.id}`}>{t("workspace.keys.expiryDate")}</Label>
                            <Input
                                id={`ws-key-expiry-${apiKey.id}`}
                                type="date"
                                min={today}
                                value={expiresOn}
                                disabled={disableExpiry}
                                onChange={(event) => setExpiresOn(event.target.value)}
                            />
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor={`ws-key-origin-${apiKey.id}`}>{t("workspace.keys.origin")}</Label>
                        <Input
                            id={`ws-key-origin-${apiKey.id}`}
                            type="url"
                            value={allowedOrigin}
                            placeholder="https://example.com"
                            onChange={(event) => setAllowedOrigin(event.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">{t("workspace.keys.originHintShort")}</p>
                    </div>
                    <div className="flex items-start justify-between gap-6">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor={`ws-disable-expiry-${apiKey.id}`}>{t("workspace.keys.disableExpiry")}</Label>
                            <p className="text-sm text-muted-foreground">{t("workspace.wsKeys.validUntilRevoked")}</p>
                        </div>
                        <Switch
                            id={`ws-disable-expiry-${apiKey.id}`}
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

/** Renders a trash icon button and confirmation dialog for revoking a workspace API key. */
function RevokeWorkspaceApiKeyButton({ apiKey, onRevoked }: { apiKey: ApiKeyRecord; onRevoked: () => void }) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [revoking, setRevoking] = useState(false)

    const revoke = async () => {
        setRevoking(true)
        try {
            const result = await revokeWorkspaceApiKey(apiKey.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            onRevoked()
            setOpen(false)
            toast.success(t("workspace.wsKeys.revoked"))
        } catch {
            toast.error(t("workspace.wsKeys.revokeFailed"))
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
                        <DialogTitle>{t("workspace.wsKeys.revokeTitle")}</DialogTitle>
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

/** Renders the Workspace API keys settings section on `/workspace` for Owners and Admins to create, edit, and revoke shared playback keys. */
export function WorkspaceApiKeysSection({
    workspaceName,
    initialKeys,
}: {
    workspaceName: string
    initialKeys: ApiKeyRecord[]
}) {
    const { t, locale } = useI18n()
    const today = useLocalToday()
    const defaultExpiry = useDefaultExpiryDate()
    const [keys, setKeys] = useState(initialKeys)
    const [name, setName] = useState("")
    const [allowedOrigin, setAllowedOrigin] = useState("")
    const [disableExpiry, setDisableExpiry] = useState(false)
    const [expiresOn, setExpiresOn] = useState<string | null>(null)
    const activeExpiresOn = expiresOn ?? defaultExpiry
    const [secret, setSecret] = useState<string | null>(null)
    const [created, setCreated] = useState<ApiKeyRecord | null>(null)
    const [creating, setCreating] = useState(false)
    const [copied, setCopied] = useState(false)

    const create = async () => {
        const expiresAt = disableExpiry ? null : expiryInstantFromDateInput(activeExpiresOn)
        const parsed = readApiKeyWrite(name, { disableExpiry, expiresAt, allowedOrigin }, undefined, locale)
        if ("error" in parsed) {
            toast.error(parsed.error)
            return
        }
        setCreating(true)
        try {
            const result = await createWorkspaceApiKey(parsed.name, {
                disableExpiry: parsed.expiresAt == null,
                expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
                allowedOrigin: parsed.allowedOrigin,
            })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setKeys((current) => [result.apiKey, ...current.filter((key) => key.id !== result.apiKey.id)])
            setSecret(result.secret)
            setCreated(result.apiKey)
            setName("")
            setAllowedOrigin("")
            setDisableExpiry(false)
            setExpiresOn(null)
            setCopied(false)
            toast.success(t("workspace.wsKeys.created"))
        } catch {
            toast.error(t("workspace.wsKeys.createFailed"))
        } finally {
            setCreating(false)
        }
    }

    const copySecret = async () => {
        if (!secret) return
        try {
            await navigator.clipboard.writeText(secret)
            setCopied(true)
            toast.success(t("workspace.keys.copiedToast"))
            window.setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error(t("workspace.keys.copyFailed"))
        }
    }

    const activeCount = keys.filter((key) => !isExpired(key)).length

    return (
        <SettingsSection
            title={t("workspace.wsKeys.title")}
            count={t("workspace.keys.activeCount", { active: activeCount, max: MAX_ACTIVE_API_KEYS })}
            description={t("workspace.wsKeys.description", { workspace: workspaceName })}
        >
            <div className="space-y-6">
                {secret && (
                    <div className="space-y-3 rounded-xl border border-[#F5A524]/50 bg-[#F5A524]/5 p-5">
                        <div>
                            <p className="font-medium">{t("workspace.keys.copyNow")}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {t("workspace.wsKeys.anyone", { workspace: workspaceName })}
                                {created?.expiresAt
                                    ? ` ${t("workspace.keys.stopsOn", { date: formatWhen(created.expiresAt, t, locale) })}`
                                    : ` ${t("workspace.keys.doesntExpire")}`}
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <Input readOnly value={secret} className="font-mono" aria-label={t("workspace.wsKeys.newKey")} onFocus={(event) => event.target.select()} />
                            <Button type="button" variant="outline" onClick={() => void copySecret()}>
                                {copied ? <Check /> : <Copy />}
                                {copied ? t("workspace.keys.copied") : t("workspace.keys.copy")}
                            </Button>
                        </div>
                        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => { setSecret(null); setCreated(null) }}>
                            {t("workspace.keys.done")}
                        </Button>
                    </div>
                )}

                <form
                    className="max-w-xl space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault()
                        void create()
                    }}
                >
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="workspace-api-key-name">{t("workspace.keys.name")}</Label>
                            <Input
                                id="workspace-api-key-name"
                                value={name}
                                maxLength={60}
                                placeholder={t("workspace.wsKeys.namePlaceholder")}
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="workspace-api-key-expiry">{t("workspace.keys.expiryDate")}</Label>
                            <Input
                                id="workspace-api-key-expiry"
                                type="date"
                                min={today}
                                value={activeExpiresOn}
                                disabled={disableExpiry}
                                onChange={(event) => setExpiresOn(event.target.value)}
                            />
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="workspace-api-key-origin">{t("workspace.keys.origin")}</Label>
                        <Input
                            id="workspace-api-key-origin"
                            type="url"
                            value={allowedOrigin}
                            placeholder="https://example.com"
                            onChange={(event) => setAllowedOrigin(event.target.value)}
                        />
                        <p className="text-sm text-muted-foreground">
                            {t("workspace.wsKeys.originHint")}
                        </p>
                    </div>
                    <div className="flex items-start justify-between gap-6">
                        <div className="space-y-1">
                            <Label htmlFor="workspace-disable-api-key-expiry">{t("workspace.keys.disableExpiry")}</Label>
                            <p className="text-sm text-muted-foreground">
                                {disableExpiry
                                    ? t("workspace.wsKeys.stillValid")
                                    : t("workspace.keys.ignoreDate")}
                            </p>
                        </div>
                        <Switch
                            id="workspace-disable-api-key-expiry"
                            checked={disableExpiry}
                            onCheckedChange={setDisableExpiry}
                        />
                    </div>
                    <Button type="submit" disabled={creating || name.trim() === ""}>
                        {creating ? t("workspace.keys.creating") : t("workspace.wsKeys.create")}
                    </Button>
                </form>

                {keys.length === 0 ? (
                    <div className="flex items-center gap-3 rounded-xl border border-dashed px-5 py-6 text-sm text-muted-foreground">
                        <KeyRound size={18} aria-hidden className="shrink-0" />
                        {t("workspace.wsKeys.empty")}
                    </div>
                ) : (
                    <ul className="-my-3 divide-y">
                        {keys.map((key) => {
                            const expired = isExpired(key)
                            return (
                                <li key={key.id} className="flex items-center gap-4 py-3">
                                    <span
                                        aria-hidden
                                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${expired ? "border border-dashed text-muted-foreground" : "bg-muted"}`}
                                    >
                                        <KeyRound size={16} />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="flex min-w-0 items-baseline gap-2">
                                            <span className={`truncate font-medium ${expired ? "text-muted-foreground" : ""}`}>{key.name}</span>
                                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{key.prefix}…</span>
                                        </p>
                                        <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground" suppressHydrationWarning>
                                            <span className={expired ? "font-medium text-destructive" : undefined}>{expiryLabel(key, t, locale)}</span>
                                            {key.allowedOrigin ? <span className="font-mono text-xs">{key.allowedOrigin}</span> : null}
                                            <span>{key.useCount === 0 ? t("workspace.keys.neverUsed") : t(key.useCount === 1 ? "workspace.keys.used.one" : "workspace.keys.used.other", { count: key.useCount.toLocaleString(locale) })}</span>
                                            {key.lastUsedAt ? <span>{t("workspace.keys.lastUsed", { time: relativeTimeLabel(key.lastUsedAt, undefined, locale).toLowerCase() })}</span> : null}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                        <EditWorkspaceApiKeyButton
                                            apiKey={key}
                                            onSaved={(next) => {
                                                setKeys((current) => current.map((item) => item.id === key.id ? { ...item, ...next } : item))
                                            }}
                                        />
                                        <RevokeWorkspaceApiKeyButton
                                            apiKey={key}
                                            onRevoked={() => {
                                                setKeys((current) => current.filter((item) => item.id !== key.id))
                                            }}
                                        />
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </div>
        </SettingsSection>
    )
}
