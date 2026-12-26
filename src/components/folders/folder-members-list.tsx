"use client"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FolderMemberRole } from "@/lib/folder-roles"
import { useI18n } from "@/components/i18n-provider"
import { personLabel, type FolderCandidate, type FolderMember, type MemberList } from "@/components/folders/folder-people"

type AddMember = (target?: string, role?: FolderMemberRole) => Promise<void>

type MemberSectionProps = {
    list: MemberList
    busy: boolean
    picked: string
    onPickedChange: (next: string) => void
    usernameInput: string
    onUsernameInputChange: (next: string) => void
    onAdd: AddMember
    onRequestRemove: (member: FolderMember) => void
}

/** Pick-a-member select plus username input that adds a person to the folder with the given role. */
function FolderMemberAdder({
    role,
    candidates,
    busy,
    picked,
    onPickedChange,
    usernameInput,
    onUsernameInputChange,
    onAdd,
    selectLabel,
    emptyPlaceholder,
    usernameLabel,
    actionLabel,
}: {
    role: FolderMemberRole
    candidates: FolderCandidate[]
    busy: boolean
    picked: string
    onPickedChange: (next: string) => void
    usernameInput: string
    onUsernameInputChange: (next: string) => void
    onAdd: AddMember
    selectLabel: string
    emptyPlaceholder: string
    usernameLabel: string
    actionLabel: string
}) {
    const { t } = useI18n()
    return (
        <div className="space-y-2">
            <div className="flex gap-2">
                <Select value={picked} onValueChange={onPickedChange} disabled={candidates.length === 0 || busy}>
                    <SelectTrigger aria-label={selectLabel}>
                        <SelectValue placeholder={candidates.length === 0 ? emptyPlaceholder : t("media.folders.chooseMember")} />
                    </SelectTrigger>
                    <SelectContent>
                        {candidates.map((person) => (
                            <SelectItem key={person.id} value={person.id}>{personLabel(person)}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button type="button" onClick={() => void onAdd(undefined, role)} disabled={!picked || busy}>
                    {actionLabel}
                </Button>
            </div>
            <div className="flex gap-2">
                <Input
                    aria-label={usernameLabel}
                    placeholder={t("media.folders.usernamePlaceholder")}
                    value={usernameInput}
                    onChange={(e) => onUsernameInputChange(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void onAdd(usernameInput, role))}
                    disabled={busy}
                />
                <Button type="button" variant="outline" onClick={() => void onAdd(usernameInput, role)} disabled={!usernameInput.trim() || busy}>
                    {actionLabel}
                </Button>
            </div>
        </div>
    )
}

/** Invited members of an Invitation folder, with creator-only role controls, remove buttons, and the invite form. */
export function FolderInvitedMembers({
    list,
    busy,
    picked,
    onPickedChange,
    usernameInput,
    onUsernameInputChange,
    onAdd,
    onRequestRemove,
    onChangeRole,
}: MemberSectionProps & { onChangeRole: (userId: string, role: FolderMemberRole) => void }) {
    const { t } = useI18n()
    return (
        <div className="space-y-3">
            <h3 className="text-sm font-medium">{t("media.folders.invitedMembers")}</h3>
            <ul className="divide-y rounded-lg border">
                {list.members.map((member) => {
                    const canRemoveMember = list.canManage && !member.isCreator && (list.isCreator || member.role !== FolderMemberRole.ADMIN)
                    return (
                        <li key={member.id} className="flex items-center justify-between gap-3 px-3 py-2">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{personLabel(member)}</p>
                                <p className="text-xs text-muted-foreground">
                                    {member.isCreator ? t("media.folders.creator") : t(`media.folders.role.${member.role}`)}
                                </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                {list.isCreator && !member.isCreator && (
                                    <Select
                                        value={member.role}
                                        onValueChange={(next) => onChangeRole(member.id, next as FolderMemberRole)}
                                        disabled={busy}
                                    >
                                        <SelectTrigger className="h-8 w-24 text-xs" aria-label={t("media.folders.roleFor", { person: personLabel(member) })}>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={FolderMemberRole.MEMBER}>{t("media.folders.role.MEMBER")}</SelectItem>
                                            <SelectItem value={FolderMemberRole.ADMIN}>{t("media.folders.role.ADMIN")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                                {canRemoveMember && (
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={t("media.folders.removePerson", { person: personLabel(member) })}
                                        onClick={() => onRequestRemove(member)}
                                    >
                                        <Trash2 className="h-4 w-4 text-destructive" />
                                    </Button>
                                )}
                            </div>
                        </li>
                    )
                })}
            </ul>
            {list.canManage && (
                <FolderMemberAdder
                    role={FolderMemberRole.MEMBER}
                    candidates={list.candidates}
                    busy={busy}
                    picked={picked}
                    onPickedChange={onPickedChange}
                    usernameInput={usernameInput}
                    onUsernameInputChange={onUsernameInputChange}
                    onAdd={onAdd}
                    selectLabel={t("media.folders.inviteMemberLabel")}
                    emptyPlaceholder={t("media.folders.everyoneInvited")}
                    usernameLabel={t("media.folders.inviteUsernameLabel")}
                    actionLabel={t("media.folders.invite")}
                />
            )}
        </div>
    )
}

/** Creator and folder admins of a Workspace-wide folder, with creator-only add and remove admin controls. */
export function FolderAdmins({
    list,
    busy,
    picked,
    onPickedChange,
    usernameInput,
    onUsernameInputChange,
    onAdd,
    onRequestRemove,
}: MemberSectionProps) {
    const { t } = useI18n()
    return (
        <div className="space-y-3">
            <h3 className="text-sm font-medium">{t("media.folders.folderAdmins")}</h3>
            <ul className="divide-y rounded-lg border">
                {list.members
                    .filter((member) => member.isCreator || member.role === FolderMemberRole.ADMIN)
                    .map((member) => (
                        <li key={member.id} className="flex items-center justify-between gap-3 px-3 py-2">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{personLabel(member)}</p>
                                <p className="text-xs text-muted-foreground">
                                    {member.isCreator ? t("media.folders.creator") : t("media.folders.role.ADMIN")}
                                </p>
                            </div>
                            {list.isCreator && !member.isCreator && (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={t("media.folders.removePerson", { person: personLabel(member) })}
                                    onClick={() => onRequestRemove(member)}
                                >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            )}
                        </li>
                    ))}
            </ul>
            {list.isCreator && (
                <FolderMemberAdder
                    role={FolderMemberRole.ADMIN}
                    candidates={list.candidates}
                    busy={busy}
                    picked={picked}
                    onPickedChange={onPickedChange}
                    usernameInput={usernameInput}
                    onUsernameInputChange={onUsernameInputChange}
                    onAdd={onAdd}
                    selectLabel={t("media.folders.adminMemberLabel")}
                    emptyPlaceholder={t("media.folders.noOtherMembers")}
                    usernameLabel={t("media.folders.adminUsernameLabel")}
                    actionLabel={t("media.folders.addAdmin")}
                />
            )}
        </div>
    )
}

/** Confirm dialog for removing a member or admin from a folder. */
export function FolderRemoveMemberDialog({
    folderName,
    member,
    busy,
    onCancel,
    onConfirm,
}: {
    folderName: string
    member: FolderMember | null
    busy: boolean
    onCancel: () => void
    onConfirm: () => void
}) {
    const { t } = useI18n()
    return (
        <Dialog open={member != null} onOpenChange={(next) => !next && onCancel()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("media.folders.removeTitle")}</DialogTitle>
                    <DialogDescription>
                        {t("media.folders.removeBody", { person: member ? personLabel(member) : "", folder: folderName })}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel} disabled={busy}>{t("common.cancel")}</Button>
                    <Button variant="destructive" onClick={onConfirm} disabled={busy}>
                        {busy ? t("media.folders.removing") : t("media.folders.removeMember")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
