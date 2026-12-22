"use client"

import { updateUserProfile, updateUserRole } from "@/app/action/admin"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Role, canChangeUserRole, formatRole, isSuperAdminRole, rolesUpTo } from "@/lib/permission-map"
import { Pencil } from "lucide-react"
import { useSession } from "next-auth/react"
import { useState } from "react"
import { toast } from "sonner"
import { accountProfileSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { displayName } from "./format"
import type { AdminUser } from "./types"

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

export function UserProfileButton({ user, actorRole }: { user: AdminUser; actorRole: Role }) {
    const [open, setOpen] = useState(false)
    const [name, setName] = useState(user.name ?? "")
    const [email, setEmail] = useState(user.email ?? "")
    const [saving, setSaving] = useState(false)

    if (!isSuperAdminRole(actorRole)) return null

    async function save() {
        const parsed = accountProfileSchema.safeParse({ name, email })
        if (!parsed.success) {
            toast.error(zodError(parsed.error))
            return
        }
        try {
            setSaving(true)
            const result = await updateUserProfile(user.id, parsed.data.name, parsed.data.email)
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
                    setName(user.name ?? "")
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
                        <DialogDescription>Change the name and email for this account.</DialogDescription>
                    </DialogHeader>
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void save()
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor={`user-name-${user.id}`}>Name</Label>
                            <Input id={`user-name-${user.id}`} value={name} onChange={(event) => setName(event.target.value)} />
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
