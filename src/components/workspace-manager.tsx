"use client"
import { ROUTES } from "@/lib/routes"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Copy, Link as LinkIcon, LogOut, Mail, Trash2 } from "lucide-react"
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
import { Button } from "@/components/ui/button"
import { SettingsSection } from "@/components/settings-section"
import { UserAvatar } from "@/components/user-avatar"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { WORKSPACE_CHANGED_EVENT } from "@/components/workspace-switcher"
import { WorkspaceApiKeysSection } from "@/components/workspace-api-keys-section"
import { formatWorkspaceRole, WorkspaceRole } from "@/lib/workspace-roles"

type Settings = NonNullable<Awaited<ReturnType<typeof fetchWorkspaceSettings>>>

function roleSentence(role: WorkspaceRole, workspaceName: string) {
    switch (role) {
        case WorkspaceRole.OWNER:
            return `You own ${workspaceName}.`
        case WorkspaceRole.ADMIN:
            return `You're an admin in ${workspaceName}.`
        case WorkspaceRole.MEMBER:
            return `You're a member of ${workspaceName}.`
        default:
            return `You're a viewer in ${workspaceName}.`
    }
}

/** Renders a trash icon button with a destructive confirmation dialog for removing members or revoking invites. */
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

/** Renders the `/workspace` settings page for renaming, managing members and invites, workspace API keys, leaving, and deleting the workspace. */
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
        <div>
            <header className="pb-8">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Workspace settings</h1>
                <p className="mt-2 text-muted-foreground">{roleSentence(workspace.role, workspace.name)}</p>
            </header>

            <SettingsSection title="Name" description="Members see this name in the workspace switcher.">
                {initial.canRename ? (
                    <form
                        className="flex max-w-lg gap-2"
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
                            {renaming ? "Saving…" : "Save"}
                        </Button>
                    </form>
                ) : (
                    <p className="font-medium">{workspace.name}</p>
                )}
            </SettingsSection>

            <SettingsSection
                title="Members"
                count={initial.members.length}
                description="Owners and admins manage every folder and video here. Members upload and manage their own. Viewers only watch."
            >
                <ul className="-my-3 divide-y">
                    {initial.members.map((member) => (
                        <li key={member.userId} className="flex items-center gap-3 py-3">
                            <UserAvatar
                                name={member.name}
                                username={member.username}
                                image={member.image}
                                size="md"
                                className={member.isYou ? "ring-2 ring-[#F5A524] ring-offset-2 ring-offset-background" : undefined}
                            />
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">
                                    {member.name || (member.username ? `@${member.username}` : member.email) || "Unnamed account"}
                                    {member.isYou && <span className="ml-1.5 text-sm font-normal text-muted-foreground">(you)</span>}
                                </p>
                                <p className="flex min-w-0 gap-x-3 text-sm text-muted-foreground">
                                    {member.username ? <span className="truncate">@{member.username}</span> : null}
                                    {member.email ? <span className="hidden truncate sm:inline">{member.email}</span> : null}
                                </p>
                            </div>
                            {member.canChangeRole ? (
                                <Select value={member.role} onValueChange={(value) => void changeRole(member.userId, value)}>
                                    <SelectTrigger className="w-28" aria-label={`Role for ${member.name || member.email}`}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initial.assignableRoles.map((role) => (
                                            <SelectItem key={role} value={role}>{formatWorkspaceRole(role)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <span className="w-28 px-3 text-sm text-muted-foreground">{formatWorkspaceRole(member.role)}</span>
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
                        </li>
                    ))}
                </ul>
            </SettingsSection>

            {initial.canInvite && (
                <SettingsSection
                    title="Invite people"
                    description={`${initial.emailAvailable
                        ? "Leave email empty for a shareable link, or enter an email to send a single-use invite."
                        : "Email is off, so share the invite link yourself. Adding an email limits the link to that address."} Invites expire in 7 days.`}
                >
                    <div className="space-y-6">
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
                                    <SelectTrigger id="invite-role" className="w-full sm:w-32">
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
                                {inviting ? "Creating…" : "Create invite"}
                            </Button>
                        </form>

                        {createdLink && (
                            <div className="space-y-2 rounded-lg border border-[#F5A524]/50 bg-[#F5A524]/5 p-3">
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
                            <div>
                                <h3 className="text-sm font-medium">Pending invites</h3>
                                <ul className="mt-2 divide-y border-y">
                                {initial.invites.map((pending) => (
                                    <li key={pending.id} className="flex items-center gap-3 py-3">
                                        <span aria-hidden className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                                            {pending.email ? <Mail size={16} /> : <LinkIcon size={16} />}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">{pending.email ?? "Shareable link"}</p>
                                            <p className="text-sm text-muted-foreground">
                                                Expires {new Date(pending.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                            </p>
                                        </div>
                                        <span className="w-28 px-3 text-sm text-muted-foreground">{formatWorkspaceRole(pending.role)}</span>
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
                                    </li>
                                ))}
                                </ul>
                            </div>
                        )}
                    </div>
                </SettingsSection>
            )}

            {!workspace.isOwner && (
                <SettingsSection
                    title="Leave workspace"
                    description="You lose access to its private videos. Videos you uploaded stay in the workspace."
                >
                    <Button type="button" variant="outline" onClick={() => void leave()} disabled={leaving}>
                        <LogOut />
                        {leaving ? "Leaving…" : "Leave workspace"}
                    </Button>
                </SettingsSection>
            )}

            <SettingsSection
                title="Videos & folders"
                description={`${initial.videos.length} ${initial.videos.length === 1 ? "video" : "videos"} and ${initial.folders.length} ${initial.folders.length === 1 ? "folder" : "folders"} in ${workspace.name}.`}
            >
                <Button variant="outline" asChild>
                    <a href={ROUTES.workspaceContent}>Open videos &amp; folders</a>
                </Button>
            </SettingsSection>

            {initial.canManageApiKeys && (
                <WorkspaceApiKeysSection
                    workspaceName={workspace.name}
                    initialKeys={initial.apiKeys}
                />
            )}

            {initial.canDelete && (
                <SettingsSection
                    title="Delete workspace"
                    tone="danger"
                    description={`Deletes every folder and video in ${workspace.name}, removes all members, and cancels pending invites. This can't be undone.`}
                >
                    <div>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setDeleteOpen(true)}
                        >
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
                                        {deleting ? "Deleting…" : "Delete workspace"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </div>
                </SettingsSection>
            )}
        </div>
    )
}
