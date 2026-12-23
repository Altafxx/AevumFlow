"use client"
import { ROUTES } from "@/lib/routes"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Copy, LogOut, Trash2 } from "lucide-react"
import { toast } from "sonner"
import {
    changeWorkspaceMemberRole,
    createWorkspaceInvite,
    deleteWorkspace,
    leaveWorkspace,
    removeWorkspaceMember,
    renameWorkspace,
    revokeWorkspaceInvite,
    type fetchWorkspaceSettings,
} from "@/app/action/workspace"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { WORKSPACE_CHANGED_EVENT } from "@/components/workspace-switcher"
import { formatWorkspaceRole, WorkspaceRole } from "@/lib/workspace-roles"

type Settings = NonNullable<Awaited<ReturnType<typeof fetchWorkspaceSettings>>>

function ConfirmButton(props: {
    label: string
    title: string
    description: string
    confirmLabel: string
    onConfirm: () => Promise<boolean>
}) {
    const [open, setOpen] = useState(false)
    const [busy, setBusy] = useState(false)

    const confirm = async () => {
        setBusy(true)
        try {
            if (await props.onConfirm()) setOpen(false)
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                aria-label={props.label}
                onClick={() => setOpen(true)}
            >
                <Trash2 />
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{props.title}</DialogTitle>
                        <DialogDescription>{props.description}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void confirm()} disabled={busy}>
                            {props.confirmLabel}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

export function WorkspaceManager({ initial }: { initial: Settings }) {
    const router = useRouter()
    const { workspace } = initial
    const [name, setName] = useState(workspace.name)
    const [renaming, setRenaming] = useState(false)
    const [inviteEmail, setInviteEmail] = useState("")
    const [inviteRole, setInviteRole] = useState<WorkspaceRole>(initial.assignableRoles.includes(WorkspaceRole.MEMBER) ? WorkspaceRole.MEMBER : initial.assignableRoles[0] ?? WorkspaceRole.VIEWER)
    const [inviting, setInviting] = useState(false)
    const [createdLink, setCreatedLink] = useState<{ link: string; note: string } | null>(null)
    const [deleteOpen, setDeleteOpen] = useState(false)
    const [deleteConfirm, setDeleteConfirm] = useState("")
    const [deleting, setDeleting] = useState(false)
    const [leaving, setLeaving] = useState(false)

    const rename = async () => {
        setRenaming(true)
        try {
            const result = await renameWorkspace(name)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            window.dispatchEvent(new Event(WORKSPACE_CHANGED_EVENT))
            router.refresh()
        } finally {
            setRenaming(false)
        }
    }

    const invite = async () => {
        setInviting(true)
        try {
            const email = inviteEmail.trim()
            const result = await createWorkspaceInvite({ role: inviteRole, email: email || undefined })
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            const note = !email
                ? "Anyone signed in with this link can join until it expires or you revoke it."
                : result.emailed
                    ? `Invite emailed to ${email}. Only that address can use it.`
                    : `Email is not available, so share this link with ${email}. Only that address can use it.`
            setCreatedLink({ link: result.link, note })
            setInviteEmail("")
            toast.success(result.emailed ? "Invite sent" : "Invite link created")
            router.refresh()
        } finally {
            setInviting(false)
        }
    }

    const copyLink = async (link: string) => {
        try {
            await navigator.clipboard.writeText(link)
            toast.success("Link copied")
        } catch {
            toast.error("Could not copy the link")
        }
    }

    const changeRole = async (userId: string, role: string) => {
        const result = await changeWorkspaceMemberRole(userId, role)
        if ("error" in result) {
            toast.error(result.error)
            return
        }
        toast.success(result.message)
        router.refresh()
    }

    const leave = async () => {
        setLeaving(true)
        try {
            const result = await leaveWorkspace()
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            router.push(ROUTES.home)
            router.refresh()
        } finally {
            setLeaving(false)
        }
    }

    const remove = async () => {
        setDeleting(true)
        try {
            const result = await deleteWorkspace(deleteConfirm)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(result.message)
            router.push(ROUTES.home)
            router.refresh()
        } finally {
            setDeleting(false)
        }
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Workspace</h1>
                <p className="text-muted-foreground">
                    Your role here: <span className="font-medium text-foreground">{formatWorkspaceRole(workspace.role)}</span>
                </p>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Name</CardTitle>
                    <CardDescription>Members see this name in the workspace switcher.</CardDescription>
                </CardHeader>
                <CardContent>
                    {initial.canRename ? (
                        <form
                            className="flex gap-2"
                            onSubmit={(event) => {
                                event.preventDefault()
                                void rename()
                            }}
                        >
                            <Input
                                aria-label="Workspace name"
                                value={name}
                                maxLength={80}
                                onChange={(event) => setName(event.target.value)}
                            />
                            <Button type="submit" disabled={renaming || !name.trim() || name.trim() === workspace.name}>
                                {renaming ? "Saving..." : "Save"}
                            </Button>
                        </form>
                    ) : (
                        <p className="font-medium">{workspace.name}</p>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Members</CardTitle>
                    <CardDescription>
                        Owners and admins manage every folder and video here. Members upload and manage their own. Viewers watch.
                    </CardDescription>
                </CardHeader>
                <CardContent className="divide-y">
                    {initial.members.map((member) => (
                        <div key={member.userId} className="flex items-center gap-3 py-3">
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">
                                    {member.name || (member.username ? `@${member.username}` : member.email) || "Unnamed account"}
                                    {member.isYou && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                                </p>
                                <p className="truncate text-sm text-muted-foreground">
                                    {[member.username ? `@${member.username}` : null, member.email].filter(Boolean).join(" · ")}
                                </p>
                            </div>
                            {member.canChangeRole ? (
                                <Select value={member.role} onValueChange={(value) => void changeRole(member.userId, value)}>
                                    <SelectTrigger className="w-32" aria-label={`Role for ${member.name || member.email}`}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initial.assignableRoles.map((role) => (
                                            <SelectItem key={role} value={role}>{formatWorkspaceRole(role)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <Badge variant={member.role === WorkspaceRole.OWNER ? "default" : "secondary"}>{formatWorkspaceRole(member.role)}</Badge>
                            )}
                            {member.canRemove ? (
                                <ConfirmButton
                                    label={`Remove ${member.name || member.email}`}
                                    title="Remove this member?"
                                    description={`${member.name || member.email} loses access to private videos in ${workspace.name}. Videos they uploaded stay in the workspace.`}
                                    confirmLabel="Remove member"
                                    onConfirm={async () => {
                                        const result = await removeWorkspaceMember(member.userId)
                                        if ("error" in result) {
                                            toast.error(result.error)
                                            return false
                                        }
                                        toast.success(result.message)
                                        router.refresh()
                                        return true
                                    }}
                                />
                            ) : (
                                <span className="w-8" />
                            )}
                        </div>
                    ))}
                </CardContent>
            </Card>

            {initial.canInvite && (
                <Card>
                    <CardHeader>
                        <CardTitle>Invite people</CardTitle>
                        <CardDescription>
                            {initial.emailAvailable
                                ? "Leave email empty for a shareable link, or enter an email to send a single-use invite."
                                : "Email is off, so share the invite link yourself. Adding an email limits the link to that address."}
                            {" "}Invites expire in 7 days.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form
                            className="flex flex-col gap-3 sm:flex-row sm:items-end"
                            onSubmit={(event) => {
                                event.preventDefault()
                                void invite()
                            }}
                        >
                            <div className="flex flex-1 flex-col gap-2">
                                <Label htmlFor="invite-email">Email or @username (optional)</Label>
                                <Input
                                    id="invite-email"
                                    type="text"
                                    placeholder="name@example.com or @username"
                                    value={inviteEmail}
                                    onChange={(event) => setInviteEmail(event.target.value)}
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="invite-role">Role</Label>
                                <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as WorkspaceRole)}>
                                    <SelectTrigger id="invite-role" className="w-32">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initial.assignableRoles.map((role) => (
                                            <SelectItem key={role} value={role}>{formatWorkspaceRole(role)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button type="submit" disabled={inviting}>
                                {inviting ? "Creating..." : "Create invite"}
                            </Button>
                        </form>

                        {createdLink && (
                            <div className="space-y-2 rounded-md border p-3">
                                <div className="flex gap-2">
                                    <Input readOnly aria-label="Invite link" value={createdLink.link} onFocus={(event) => event.target.select()} />
                                    <Button type="button" variant="outline" size="icon" aria-label="Copy invite link" onClick={() => void copyLink(createdLink.link)}>
                                        <Copy />
                                    </Button>
                                </div>
                                <p className="text-sm text-muted-foreground">{createdLink.note}</p>
                            </div>
                        )}

                        {initial.invites.length > 0 && (
                            <div className="divide-y">
                                {initial.invites.map((pending) => (
                                    <div key={pending.id} className="flex items-center gap-3 py-3">
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">{pending.email ?? "Shareable link"}</p>
                                            <p className="text-sm text-muted-foreground">
                                                Expires {new Date(pending.expiresAt).toLocaleDateString()}
                                            </p>
                                        </div>
                                        <Badge variant="secondary">{formatWorkspaceRole(pending.role)}</Badge>
                                        <ConfirmButton
                                            label={`Revoke invite for ${pending.email ?? "shareable link"}`}
                                            title="Revoke this invite?"
                                            description="The link stops working right away. People who already joined stay members."
                                            confirmLabel="Revoke invite"
                                            onConfirm={async () => {
                                                const result = await revokeWorkspaceInvite(pending.id)
                                                if ("error" in result) {
                                                    toast.error(result.error)
                                                    return false
                                                }
                                                toast.success(result.message)
                                                router.refresh()
                                                return true
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {!workspace.isOwner && (
                <Card>
                    <CardHeader>
                        <CardTitle>Leave workspace</CardTitle>
                        <CardDescription>You lose access to its private videos. Videos you uploaded stay in the workspace.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button type="button" variant="outline" onClick={() => void leave()} disabled={leaving}>
                            <LogOut />
                            {leaving ? "Leaving..." : "Leave workspace"}
                        </Button>
                    </CardContent>
                </Card>
            )}

            {initial.canDelete && (
                <Card className="border-destructive/50">
                    <CardHeader>
                        <CardTitle>Delete workspace</CardTitle>
                        <CardDescription>
                            Deletes every folder and video in {workspace.name}, removes all members, and cancels pending invites. This cannot be undone.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button type="button" variant="destructive" onClick={() => setDeleteOpen(true)}>
                            <Trash2 />
                            Delete workspace
                        </Button>
                        <Dialog
                            open={deleteOpen}
                            onOpenChange={(open) => {
                                setDeleteOpen(open)
                                if (!open) setDeleteConfirm("")
                            }}
                        >
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Delete {workspace.name}?</DialogTitle>
                                    <DialogDescription>
                                        All of its folders and videos are deleted for everyone. Type the workspace name to confirm.
                                    </DialogDescription>
                                </DialogHeader>
                                <Input
                                    aria-label="Workspace name to confirm"
                                    value={deleteConfirm}
                                    placeholder={workspace.name}
                                    onChange={(event) => setDeleteConfirm(event.target.value)}
                                />
                                <DialogFooter>
                                    <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        onClick={() => void remove()}
                                        disabled={deleting || deleteConfirm.trim() !== workspace.name}
                                    >
                                        {deleting ? "Deleting..." : "Delete workspace"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </CardContent>
                </Card>
            )}
        </div>
    )
}
