"use client"

import { banUser, unbanUser, updateUserProfile, updateUserRole } from "@/app/action/admin-users"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useI18n } from "@/components/i18n-provider"
import { Role, canBanUser, canChangeUserRole, isSuperAdminRole, rolesUpTo } from "@/lib/permission-map"
import { Ban, Pencil, RotateCcw } from "lucide-react"
import { useSession } from "next-auth/react"
import { useState } from "react"
import { toast } from "sonner"
import { emailSchema, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { BAN_DURATIONS, type BanDuration } from "@/lib/user-ban"
import { displayName, formatCreatedAt } from "./format"
import type { AdminUser } from "./types"

/** Renders a role selector (or read-only label) for a user row, calling `updateUserRole` and confirming super-admin handoff. */
export function UserRoleControl({ user, actorRole }: { user: AdminUser; actorRole: Role }) {
    const { t } = useI18n()
    const { update } = useSession()
    const [pendingRole, setPendingRole] = useState<Role | null>(null)
    const [saving, setSaving] = useState(false)
    const editable = canChangeUserRole(actorRole, user.role, user.role)
    const label = displayName(user.name) === "—" ? displayName(user.email) : displayName(user.name)

    async function save(nextRole: Role) {
        try {
            setSaving(true)
            const result = await updateUserRole(user.id, nextRole)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            if (result.transferred) {
                await update()
                toast.success(t("admin.users.handedOver", { name: label }))
            } else {
                toast.success(t("admin.users.roleChanged", { name: label, role: t(`admin.role.${nextRole}`).toLowerCase() }))
            }
            setPendingRole(null)
        } catch {
            toast.error(t("admin.users.roleFailed"))
        } finally {
            setSaving(false)
        }
    }

    if (!editable) {
        return <span className="text-sm">{t(`admin.role.${user.role}`)}</span>
    }

    return (
        <>
            <Select
                value={user.role}
                disabled={saving}
                onValueChange={(value) => {
                    const nextRole = rolesUpTo(actorRole).find((role) => role === value)
                    if (!nextRole || nextRole === user.role) return
                    if (nextRole === Role.SUPER_ADMIN) {
                        setPendingRole(nextRole)
                        return
                    }
                    void save(nextRole)
                }}
            >
                <SelectTrigger className="h-8 w-36" aria-label={t("admin.users.roleFor", { name: label })}>
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {rolesUpTo(actorRole).map((role) => (
                        <SelectItem key={role} value={role}>
                            {t(`admin.role.${role}`)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Dialog open={pendingRole === Role.SUPER_ADMIN} onOpenChange={(open) => { if (!open) setPendingRole(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.users.handoverTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.users.handoverBody")}
                            {` ${t("admin.users.handoverReceive", { name: label })}`}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPendingRole(null)} disabled={saving}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void save(Role.SUPER_ADMIN)} disabled={saving}>
                            {saving ? t("common.saving") : t("admin.users.makeSuperAdmin")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** Renders a super-admin edit icon button and dialog to update a user's name and email via `updateUserProfile`. */
export function UserProfileButton({ user, actorRole }: { user: AdminUser; actorRole: Role }) {
    const { t, locale } = useI18n()
    const [open, setOpen] = useState(false)
    const [firstName, setFirstName] = useState("")
    const [middleName, setMiddleName] = useState("")
    const [lastName, setLastName] = useState("")
    const [email, setEmail] = useState("")
    const [saving, setSaving] = useState(false)

    if (!isSuperAdminRole(actorRole)) return null

    async function save() {
        const details = userProfileDetailsSchema.pick({ firstName: true, middleName: true, lastName: true }).safeParse({ firstName, middleName, lastName })
        if (!details.success) {
            toast.error(zodError(details.error, locale))
            return
        }
        const parsedEmail = emailSchema.safeParse(email)
        if (!parsedEmail.success) {
            toast.error(zodError(parsedEmail.error, locale))
            return
        }
        try {
            setSaving(true)
            const result = await updateUserProfile(user.id, { ...details.data, email: parsedEmail.data })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.users.accountUpdated"))
            setOpen(false)
        } catch {
            toast.error(t("admin.users.accountUpdateFailed"))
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
                aria-label={t("admin.users.editName", { name: displayName(user.name) })}
                onClick={() => {
                    setFirstName(user.firstName ?? (user.lastName ? "" : user.name ?? ""))
                    setMiddleName(user.middleName ?? "")
                    setLastName(user.lastName ?? "")
                    setEmail(user.email ?? "")
                    setOpen(true)
                }}
            >
                <Pencil />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.users.editTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.users.editDescription", { username: user.username })}
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                            <div className="space-y-2">
                                <Label htmlFor={`user-first-${user.id}`}>{t("admin.users.firstName")}</Label>
                                <Input id={`user-first-${user.id}`} value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`user-middle-${user.id}`}>{t("admin.users.middleName")}</Label>
                                <Input id={`user-middle-${user.id}`} value={middleName} maxLength={40} placeholder={t("admin.users.optional")} onChange={(event) => setMiddleName(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`user-last-${user.id}`}>{t("admin.users.lastName")}</Label>
                                <Input id={`user-last-${user.id}`} value={lastName} maxLength={40} onChange={(event) => setLastName(event.target.value)} />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor={`user-email-${user.id}`}>{t("admin.users.email")}</Label>
                            <Input id={`user-email-${user.id}`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={saving}>{saving ? t("common.saving") : t("common.save")}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    )
}

/**
 * Renders a ban/unban icon button and confirmation dialog (supporting permanent and temporary durations) for lower-ranked user rows.
 * When mail can be sent and the account has a verified address, the dialog offers to email the user about the change.
 */
export function UserBanButton({ user, actorRole, mailAvailable = false }: { user: AdminUser; actorRole: Role; mailAvailable?: boolean }) {
    const { t, locale } = useI18n()
    const [open, setOpen] = useState(false)
    const [reason, setReason] = useState("")
    const [duration, setDuration] = useState<BanDuration>("permanent")
    const [notify, setNotify] = useState(true)
    const [saving, setSaving] = useState(false)

    if (!canBanUser(actorRole, user.role)) return null

    const label = displayName(user.name) === "—" ? displayName(user.email) : displayName(user.name)
    const banned = Boolean(user.bannedAt)
    const canEmail = mailAvailable && user.emailVerified && Boolean(user.email)
    const emailHint = !mailAvailable
        ? t("admin.users.notifyMailOff")
        : canEmail
            ? t(banned ? "admin.users.notifyHint" : "admin.users.notifyHintBan", { email: user.email ?? "" })
            : t("admin.users.notifyUnverified")

    async function submit() {
        try {
            setSaving(true)
            const sendNotice = canEmail && notify
            const result = banned ? await unbanUser(user.id, sendNotice) : await banUser(user.id, reason, duration, sendNotice)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(banned ? t("admin.users.unbanned", { name: label }) : t("admin.users.bannedToast", { name: label }), {
                description: result.notice === "sent" ? t("admin.users.notifySent", { email: user.email ?? "" }) : undefined,
            })
            if (result.notice === "failed" || result.notice === "unavailable") toast.warning(t("admin.users.notifyFailed", { name: label }))
            setOpen(false)
        } catch {
            toast.error(banned ? t("admin.users.unbanFailed") : t("admin.users.banFailed"))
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
                className={banned ? "h-8 w-8 text-emerald-600 hover:text-emerald-700" : "h-8 w-8 text-destructive hover:text-destructive"}
                aria-label={banned ? t("admin.users.unbanName", { name: label }) : t("admin.users.banName", { name: label })}
                title={banned ? t("admin.users.unbanUser") : t("admin.users.banUser")}
                onClick={() => {
                    setReason("")
                    setDuration("permanent")
                    setNotify(true)
                    setOpen(true)
                }}
            >
                {banned ? <RotateCcw /> : <Ban />}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{banned ? t("admin.users.unbanTitle") : t("admin.users.banTitle")}</DialogTitle>
                        <DialogDescription>
                            {banned
                                ? t("admin.users.unbanBody", { name: label, username: user.username })
                                : t("admin.users.banBody", { name: label, username: user.username })}
                        </DialogDescription>
                    </DialogHeader>
                    {banned ? (
                        (user.banExpiresAt || user.banReason) ? (
                            <div className="space-y-1 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                                {user.banExpiresAt ? (
                                    <p>{t("admin.users.expiresLabel", { date: formatCreatedAt(user.banExpiresAt, locale) })}</p>
                                ) : null}
                                {user.banReason ? (
                                    <p>{t("admin.users.reasonLabel", { reason: user.banReason })}</p>
                                ) : null}
                            </div>
                        ) : null
                    ) : (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor={`ban-duration-${user.id}`}>{t("admin.users.duration")}</Label>
                                <Select value={duration} onValueChange={(value) => setDuration(value as BanDuration)}>
                                    <SelectTrigger id={`ban-duration-${user.id}`}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {BAN_DURATIONS.map((item) => (
                                            <SelectItem key={item.value} value={item.value}>
                                                {t(`admin.ban.duration.${item.value}`)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`ban-reason-${user.id}`}>{t("admin.users.reasonOptional")}</Label>
                                <Input
                                    id={`ban-reason-${user.id}`}
                                    value={reason}
                                    maxLength={200}
                                    placeholder={t("admin.users.reasonPlaceholder")}
                                    onChange={(event) => setReason(event.target.value)}
                                />
                            </div>
                        </div>
                    )}
                    <div className="flex items-start justify-between gap-4 rounded-md border px-3 py-2.5">
                        <div className="min-w-0 space-y-0.5">
                            <Label htmlFor={`ban-notify-${user.id}`}>{t("admin.users.notifyLabel", { name: label })}</Label>
                            <p className="break-words text-sm text-muted-foreground">{emailHint}</p>
                        </div>
                        <Switch
                            id={`ban-notify-${user.id}`}
                            checked={canEmail && notify}
                            onCheckedChange={setNotify}
                            disabled={!canEmail || saving}
                        />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant={banned ? "default" : "destructive"}
                            onClick={() => void submit()}
                            disabled={saving}
                        >
                            {saving
                                ? (banned ? t("admin.users.unbanning") : t("admin.users.banning"))
                                : (banned ? t("admin.users.unbanUser") : t("admin.users.banUser"))}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
