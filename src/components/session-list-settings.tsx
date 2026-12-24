"use client"

import { fetchMySessions, revokeOtherSessions, revokeSession, type UserSessionItem } from "@/app/action/sessions"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { formatCreatedAt } from "@/components/admin/v1/format"
import { describeUserAgent } from "@/lib/user-agent"
import { Loader2, Monitor, Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"

/** Lists the signed-in user's active sessions on `/settings` and lets them revoke individual or all other sessions with confirmation dialogs. */
export function SessionListSettings() {
    const [sessions, setSessions] = useState<UserSessionItem[] | null>(null)
    const [busy, setBusy] = useState(false)
    const [confirmTarget, setConfirmTarget] = useState<UserSessionItem | null>(null)
    const [confirmOthers, setConfirmOthers] = useState(false)

    const load = useCallback(async () => {
        try {
            const list = await fetchMySessions()
            setSessions(list)
        } catch {
            toast.error("Could not load active sessions")
            setSessions([])
        }
    }, [])

    useEffect(() => {
        let cancelled = false
        fetchMySessions()
            .then((list) => {
                if (!cancelled) setSessions(list)
            })
            .catch(() => {
                if (!cancelled) {
                    toast.error("Could not load active sessions")
                    setSessions([])
                }
            })
        return () => {
            cancelled = true
        }
    }, [])

    const handleRevokeOne = async () => {
        if (!confirmTarget) return
        setBusy(true)
        try {
            const result = await revokeSession(confirmTarget.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Session revoked")
            setConfirmTarget(null)
            await load()
        } finally {
            setBusy(false)
        }
    }

    const handleRevokeOthers = async () => {
        setBusy(true)
        try {
            const result = await revokeOtherSessions()
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.count === 1 ? "Signed out 1 other device" : `Signed out ${result.count} other devices`)
            setConfirmOthers(false)
            await load()
        } finally {
            setBusy(false)
        }
    }

    const otherCount = sessions ? sessions.filter((s) => !s.isCurrent).length : 0

    return (
        <SettingsSection
            title="Active sessions"
            description="Devices currently signed in to your account. Revoking a session signs that device out."
        >
            {sessions === null ? (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Loading sessions...
                </div>
            ) : sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    No tracked sessions yet. Sign out and sign back in to start tracking this device.
                </p>
            ) : (
                <div className="space-y-4">
                    <ul className="divide-y rounded-lg border">
                        {sessions.map((item) => (
                            <li key={item.id} className="flex items-center justify-between gap-4 px-4 py-3">
                                <div className="flex min-w-0 items-start gap-3">
                                    <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-sm font-medium">
                                                {describeUserAgent(item.userAgent)}
                                            </p>
                                            {item.isCurrent ? (
                                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                                    Current
                                                </span>
                                            ) : null}
                                        </div>
                                        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                            {item.ipAddress ? <span>{item.ipAddress}</span> : null}
                                            <span>Signed in {formatCreatedAt(item.createdAt)}</span>
                                            <span>Last active {formatCreatedAt(item.lastSeenAt)}</span>
                                        </p>
                                    </div>
                                </div>
                                {!item.isCurrent ? (
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Revoke ${describeUserAgent(item.userAgent)}`}
                                        disabled={busy}
                                        onClick={() => setConfirmTarget(item)}
                                    >
                                        <Trash2 className="h-4 w-4 text-destructive" />
                                    </Button>
                                ) : null}
                            </li>
                        ))}
                    </ul>

                    {otherCount > 0 ? (
                        <div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => setConfirmOthers(true)}
                            >
                                Sign out other devices ({otherCount})
                            </Button>
                        </div>
                    ) : null}
                </div>
            )}

            <Dialog open={confirmTarget !== null} onOpenChange={(open) => !open && setConfirmTarget(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Revoke session?</DialogTitle>
                        <DialogDescription>
                            {confirmTarget ? `${describeUserAgent(confirmTarget.userAgent)} will be signed out on its next request.` : ""}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmTarget(null)} disabled={busy}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={() => void handleRevokeOne()} disabled={busy}>
                            Revoke
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmOthers} onOpenChange={setConfirmOthers}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Sign out other devices?</DialogTitle>
                        <DialogDescription>
                            This revokes all other active sessions on your account. Your current device stays signed in.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmOthers(false)} disabled={busy}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={() => void handleRevokeOthers()} disabled={busy}>
                            Sign out other devices
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </SettingsSection>
    )
}
