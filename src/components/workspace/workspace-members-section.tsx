"use client"

import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { changeWorkspaceMemberRole, removeWorkspaceMember } from "@/app/action/workspace-members"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { UserAvatar } from "@/components/user-avatar"
import { WorkspaceConfirmButton } from "@/components/workspace/workspace-confirm-button"
import type { WorkspaceSettings } from "@/components/workspace/workspace-settings-types"
import { WorkspaceRole } from "@/lib/workspace-roles"

/** Renders the workspace members list with per-member role selects and remove buttons where the viewer may use them. */
export function WorkspaceMembersSection({
    members,
    assignableRoles,
    workspaceName,
}: {
    members: WorkspaceSettings["members"]
    assignableRoles: WorkspaceSettings["assignableRoles"]
    workspaceName: string
}) {
    const router = useRouter()
    const { t } = useI18n()
    const roleLabel = (role: WorkspaceRole) => t(`workspace.role.${role}` as const)

    const changeRole = async (userId: string, role: string) => {
        const result = await changeWorkspaceMemberRole(userId, role)
        if ("error" in result) {
            toast.error(result.error)
            return
        }
        toast.success(result.message)
        router.refresh()
    }

    return (
        <SettingsSection
            title={t("workspace.members.title")}
            count={members.length}
            description={t("workspace.members.description")}
        >
            <ul className="-my-3 divide-y">
                {members.map((member) => (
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
                                    {assignableRoles.map((role) => (
                                        <SelectItem key={role} value={role}>{roleLabel(role)}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <span className="w-28 px-3 text-sm text-muted-foreground">{roleLabel(member.role)}</span>
                        )}
                        {member.canRemove ? (
                            <WorkspaceConfirmButton
                                label={t("workspace.members.removeLabel", { name: member.name || member.email || "" })}
                                title={t("workspace.members.removeTitle")}
                                description={t("workspace.members.removeBody", { name: member.name || member.email || "", workspace: workspaceName })}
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
    )
}
