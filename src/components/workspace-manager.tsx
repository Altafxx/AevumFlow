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
import { useI18n } from "@/components/i18n-provider"
import { WorkspaceRole } from "@/lib/workspace-roles"

type Settings = NonNullable<Awaited<ReturnType<typeof fetchWorkspaceSettings>>>

/** Renders a trash icon button with a destructive confirmation dialog for removing members or revoking invites. */
function ConfirmButton(props: {
    label: string
    title: string
    description: string
    confirmLabel: string
    onConfirm: () => Promise<boolean>
}) {
    const { t } = useI18n()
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
                            {t("common.cancel")}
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
    const { t, locale } = useI18n()
    const roleLabel = (role: WorkspaceRole) => t(`workspace.role.${role}` as const)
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
                ? t("workspace.invite.noteLink")
                : result.emailed
                    ? t("workspace.invite.noteEmailed", { email })
                    : t("workspace.invite.noteShare", { email })
            setCreatedLink({ link: result.link, note })
            setInviteEmail("")
            toast.success(result.emailed ? t("workspace.invite.sent") : t("workspace.invite.linkCreated"))
            router.refresh()
        } finally {
            setInviting(false)
        }
    }

    const copyLink = async (link: string) => {
        try {
            await navigator.clipboard.writeText(link)
            toast.success(t("workspace.invite.linkCopied"))
        } catch {
            toast.error(t("workspace.invite.copyFailed"))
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
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("workspace.settings.title")}</h1>
                <p className="mt-2 text-muted-foreground">{t(`workspace.roleSentence.${workspace.role}` as const, { workspace: workspace.name })}</p>
            </header>

            <SettingsSection title={t("workspace.name.title")} description={t("workspace.name.description")}>
                {initial.canRename ? (
                    <form
                        className="flex max-w-lg gap-2"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void rename()
                        }}
                    >
                        <Input
                            aria-label={t("workspace.name.label")}
                            value={name}
                            maxLength={80}
                            onChange={(event) => setName(event.target.value)}
                        />
                        <Button type="submit" disabled={renaming || !name.trim() || name.trim() === workspace.name}>
                            {renaming ? t("common.saving") : t("common.save")}
                        </Button>
                    </form>
                ) : (
                    <p className="font-medium">{workspace.name}</p>
                )}
            </SettingsSection>

            <SettingsSection
                title={t("workspace.members.title")}
                count={initial.members.length}
                description={t("workspace.members.description")}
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
                                    {member.name || (member.username ? `@${member.username}` : member.email) || t("workspace.members.unnamed")}
                                    {member.isYou && <span className="ml-1.5 text-sm font-normal text-muted-foreground">{t("workspace.members.you")}</span>}
                                </p>
                                <p className="flex min-w-0 gap-x-3 text-sm text-muted-foreground">
                                    {member.username ? <span className="truncate">@{member.username}</span> : null}
                                    {member.email ? <span className="hidden truncate sm:inline">{member.email}</span> : null}
                                </p>
                            </div>
                            {member.canChangeRole ? (
                                <Select value={member.role} onValueChange={(value) => void changeRole(member.userId, value)}>
                                    <SelectTrigger className="w-28" aria-label={t("workspace.members.roleFor", { name: member.name || member.email || "" })}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initial.assignableRoles.map((role) => (
                                            <SelectItem key={role} value={role}>{roleLabel(role)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <span className="w-28 px-3 text-sm text-muted-foreground">{roleLabel(member.role)}</span>
                            )}
                            {member.canRemove ? (
                                <ConfirmButton
                                    label={t("workspace.members.removeLabel", { name: member.name || member.email || "" })}
                                    title={t("workspace.members.removeTitle")}
                                    description={t("workspace.members.removeBody", { name: member.name || member.email || "", workspace: workspace.name })}
                                    confirmLabel={t("workspace.members.removeConfirm")}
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
                    title={t("workspace.invite.title")}
                    description={`${initial.emailAvailable
                        ? t("workspace.invite.descriptionEmail")
                        : t("workspace.invite.descriptionNoEmail")} ${t("workspace.invite.expiryNote")}`}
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
                                <Label htmlFor="invite-email">{t("workspace.invite.emailLabel")}</Label>
                                <Input
                                    id="invite-email"
                                    type="text"
                                    placeholder={t("workspace.invite.emailPlaceholder")}
                                    value={inviteEmail}
                                    onChange={(event) => setInviteEmail(event.target.value)}
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="invite-role">{t("workspace.invite.role")}</Label>
                                <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as WorkspaceRole)}>
                                    <SelectTrigger id="invite-role" className="w-full sm:w-32">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initial.assignableRoles.map((role) => (
                                            <SelectItem key={role} value={role}>{roleLabel(role)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button type="submit" disabled={inviting}>
                                {inviting ? t("workspace.invite.creating") : t("workspace.invite.create")}
                            </Button>
                        </form>

                        {createdLink && (
                            <div className="space-y-2 rounded-lg border border-[#F5A524]/50 bg-[#F5A524]/5 p-3">
                                <div className="flex gap-2">
                                    <Input readOnly aria-label={t("workspace.invite.link")} value={createdLink.link} onFocus={(event) => event.target.select()} />
                                    <Button type="button" variant="outline" size="icon" aria-label={t("workspace.invite.copyLink")} onClick={() => void copyLink(createdLink.link)}>
                                        <Copy />
                                    </Button>
                                </div>
                                <p className="text-sm text-muted-foreground">{createdLink.note}</p>
                            </div>
                        )}

                        {initial.invites.length > 0 && (
                            <div>
                                <h3 className="text-sm font-medium">{t("workspace.invite.pending")}</h3>
                                <ul className="mt-2 divide-y border-y">
                                {initial.invites.map((pending) => (
                                    <li key={pending.id} className="flex items-center gap-3 py-3">
                                        <span aria-hidden className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                                            {pending.email ? <Mail size={16} /> : <LinkIcon size={16} />}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">{pending.email ?? t("workspace.invite.shareable")}</p>
                                            <p className="text-sm text-muted-foreground">
                                                {t("workspace.invite.expires", { date: new Date(pending.expiresAt).toLocaleDateString(locale, { month: "short", day: "numeric" }) })}
                                            </p>
                                        </div>
                                        <span className="w-28 px-3 text-sm text-muted-foreground">{roleLabel(pending.role)}</span>
                                        <ConfirmButton
                                            label={t("workspace.invite.revokeLabel", { target: pending.email ?? t("workspace.invite.shareableLower") })}
                                            title={t("workspace.invite.revokeTitle")}
                                            description={t("workspace.invite.revokeBody")}
                                            confirmLabel={t("workspace.invite.revokeConfirm")}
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
                    title={t("workspace.leave.title")}
                    description={t("workspace.leave.description")}
                >
                    <Button type="button" variant="outline" onClick={() => void leave()} disabled={leaving}>
                        <LogOut />
                        {leaving ? t("workspace.leave.leaving") : t("workspace.leave.title")}
                    </Button>
                </SettingsSection>
            )}

            <SettingsSection
                title={t("workspace.content.title")}
                description={t("workspace.content.description", {
                    videos: t(initial.videos.length === 1 ? "common.videoCount.one" : "common.videoCount.other", { count: initial.videos.length }),
                    folders: t(initial.folders.length === 1 ? "workspace.folderCount.one" : "workspace.folderCount.other", { count: initial.folders.length }),
                    workspace: workspace.name,
                })}
            >
                <Button variant="outline" asChild>
                    <a href={ROUTES.workspaceContent}>{t("workspace.content.open")}</a>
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
                    title={t("workspace.delete.title")}
                    tone="danger"
                    description={t("workspace.delete.description", { workspace: workspace.name })}
                >
                    <div>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setDeleteOpen(true)}
                        >
                            <Trash2 />
                            {t("workspace.delete.title")}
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
                                    <DialogTitle>{t("workspace.delete.dialogTitle", { workspace: workspace.name })}</DialogTitle>
                                    <DialogDescription>
                                        {t("workspace.delete.dialogBody")}
                                    </DialogDescription>
                                </DialogHeader>
                                <Input
                                    aria-label={t("workspace.delete.confirmLabel")}
                                    value={deleteConfirm}
                                    placeholder={workspace.name}
                                    onChange={(event) => setDeleteConfirm(event.target.value)}
                                />
                                <DialogFooter>
                                    <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                                        {t("common.cancel")}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        onClick={() => void remove()}
                                        disabled={deleting || deleteConfirm.trim() !== workspace.name}
                                    >
                                        {deleting ? t("workspace.delete.deleting") : t("workspace.delete.title")}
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
