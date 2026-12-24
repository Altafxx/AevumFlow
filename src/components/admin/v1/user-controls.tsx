"use client"

import { banUser, unbanUser, updateUserProfile, updateUserRole } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Role, canBanUser, canChangeUserRole, formatRole, isSuperAdminRole, rolesUpTo } from "@/lib/permission-map"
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
                toast.success(`${label} is now the super admin. Your role is admin.`)
            } else {
                toast.success(`${label} is now ${formatRole(nextRole).toLowerCase()}`)
            }
            setPendingRole(null)
        } catch {
            toast.error("Could not change that role")
        } finally {
            setSaving(false)
        }
    }

    if (!editable) {
        return <span className="text-sm">{formatRole(user.role)}</span>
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
                <SelectTrigger className="h-8 w-36" aria-label={`Role for ${label}`}>
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {rolesUpTo(actorRole).map((role) => (
                        <SelectItem key={role} value={role}>
                            {formatRole(role)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Dialog open={pendingRole === Role.SUPER_ADMIN} onOpenChange={(open) => { if (!open) setPendingRole(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Hand over super admin?</DialogTitle>
                        <DialogDescription>
                            There can only be one super admin. You will be removed as super admin and demoted to admin.
                            {` ${label} will receive super admin privileges.`}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPendingRole(null)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void save(Role.SUPER_ADMIN)} disabled={saving}>
                            {saving ? "Saving…" : "Make super admin"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** Renders a super-admin edit icon button and dialog to update a user's name and email via `updateUserProfile`. */
export function UserProfileButton({ user, actorRole }: { user: AdminUser; actorRole: Role }) {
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
            toast.error(zodError(details.error))
            return
        }
        const parsedEmail = emailSchema.safeParse(email)
        if (!parsedEmail.success) {
            toast.error(zodError(parsedEmail.error))
            return
        }
        try {
            setSaving(true)
            const result = await updateUserProfile(user.id, { ...details.data, email: parsedEmail.data })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Account updated")
            setOpen(false)
        } catch {
            toast.error("Could not update that account")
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
                aria-label={`Edit ${displayName(user.name)}`}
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
                        <DialogTitle>Edit account</DialogTitle>
                        <DialogDescription>
                            Change the name and email for @{user.username}. Only the account owner changes their username and date of birth.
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
                                <Label htmlFor={`user-first-${user.id}`}>First name</Label>
                                <Input id={`user-first-${user.id}`} value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`user-middle-${user.id}`}>Middle name</Label>
                                <Input id={`user-middle-${user.id}`} value={middleName} maxLength={40} placeholder="Optional" onChange={(event) => setMiddleName(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`user-last-${user.id}`}>Last name</Label>
                                <Input id={`user-last-${user.id}`} value={lastName} maxLength={40} onChange={(event) => setLastName(event.target.value)} />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor={`user-email-${user.id}`}>Email</Label>
                            <Input id={`user-email-${user.id}`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** Renders a ban/unban icon button and confirmation dialog (supporting permanent and temporary durations) for lower-ranked user rows. */
export function UserBanButton({ user, actorRole }: { user: AdminUser; actorRole: Role }) {
    const [open, setOpen] = useState(false)
    const [reason, setReason] = useState("")
    const [duration, setDuration] = useState<BanDuration>("permanent")
    const [saving, setSaving] = useState(false)

    if (!canBanUser(actorRole, user.role)) return null

    const label = displayName(user.name) === "—" ? displayName(user.email) : displayName(user.name)
    const banned = Boolean(user.bannedAt)

    async function submit() {
        try {
            setSaving(true)
            const result = banned ? await unbanUser(user.id) : await banUser(user.id, reason, duration)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(banned ? `${label} has been unbanned` : `${label} has been banned`)
            setOpen(false)
        } catch {
            toast.error(banned ? "Could not unban that account" : "Could not ban that account")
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
                aria-label={banned ? `Unban ${label}` : `Ban ${label}`}
                title={banned ? "Unban user" : "Ban user"}
                onClick={() => {
                    setReason("")
                    setDuration("permanent")
                    setOpen(true)
                }}
            >
                {banned ? <RotateCcw /> : <Ban />}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{banned ? "Unban user?" : "Ban user?"}</DialogTitle>
                        <DialogDescription>
                            {banned
                                ? `Restore sign-in and personal API key access for ${label} (@${user.username}).`
                                : `${label} (@${user.username}) will be signed out immediately and blocked from signing in or using personal API keys.`}
                        </DialogDescription>
                    </DialogHeader>
                    {banned ? (
                        (user.banExpiresAt || user.banReason) ? (
                            <div className="space-y-1 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                                {user.banExpiresAt ? (
                                    <p>Expires: {formatCreatedAt(user.banExpiresAt)}</p>
                                ) : null}
                                {user.banReason ? (
                                    <p>Reason: {user.banReason}</p>
                                ) : null}
                            </div>
                        ) : null
                    ) : (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor={`ban-duration-${user.id}`}>Duration</Label>
                                <Select value={duration} onValueChange={(value) => setDuration(value as BanDuration)}>
                                    <SelectTrigger id={`ban-duration-${user.id}`}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {BAN_DURATIONS.map((item) => (
                                            <SelectItem key={item.value} value={item.value}>
                                                {item.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor={`ban-reason-${user.id}`}>Reason (optional)</Label>
                                <Input
                                    id={`ban-reason-${user.id}`}
                                    value={reason}
                                    maxLength={200}
                                    placeholder="Optional note for staff"
                                    onChange={(event) => setReason(event.target.value)}
                                />
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant={banned ? "default" : "destructive"}
                            onClick={() => void submit()}
                            disabled={saving}
                        >
                            {saving ? (banned ? "Unbanning…" : "Banning…") : (banned ? "Unban user" : "Ban user")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
