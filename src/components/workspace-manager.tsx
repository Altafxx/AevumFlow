"use client"
import { ROUTES } from "@/lib/routes"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { History, LogOut } from "lucide-react"
import { AUDIT_LOG_RETENTION_DAYS } from "@/lib/audit-retention"
import { toast } from "sonner"
import { leaveWorkspace } from "@/app/action/workspace-members"
import { renameWorkspace } from "@/app/action/workspace-settings"
import { Button } from "@/components/ui/button"
import { SettingsSection } from "@/components/settings-section"
import { Input } from "@/components/ui/input"
import { WORKSPACE_CHANGED_EVENT } from "@/components/workspace-switcher"
import { WorkspaceApiKeysSection } from "@/components/workspace-api-keys-section"
import { useI18n } from "@/components/i18n-provider"
import { WorkspaceDeleteSection } from "@/components/workspace/workspace-delete-section"
import { WorkspaceInvitesSection } from "@/components/workspace/workspace-invites-section"
import { WorkspaceMembersSection } from "@/components/workspace/workspace-members-section"
import type { WorkspaceSettings } from "@/components/workspace/workspace-settings-types"

/** Renders the `/workspace` settings page for renaming, managing members and invites, workspace API keys, leaving, and deleting the workspace. */
export function WorkspaceManager({ initial }: { initial: WorkspaceSettings }) {
    const router = useRouter()
    const { t } = useI18n()
    const { workspace } = initial
    const [name, setName] = useState(workspace.name)
    const [renaming, setRenaming] = useState(false)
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

            <WorkspaceMembersSection
                members={initial.members}
                assignableRoles={initial.assignableRoles}
                workspaceName={workspace.name}
            />

            {initial.canInvite && (
                <WorkspaceInvitesSection
                    assignableRoles={initial.assignableRoles}
                    invites={initial.invites}
                    emailAvailable={initial.emailAvailable}
                />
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
                <SettingsSection
                    title={t("audit.workspaceLink.title")}
                    description={t("audit.workspaceLink.description", { workspace: workspace.name, days: AUDIT_LOG_RETENTION_DAYS })}
                >
                    <Button variant="outline" asChild>
                        <a href={ROUTES.workspaceAudit}>
                            <History />
                            {t("audit.workspaceLink.open")}
                        </a>
                    </Button>
                </SettingsSection>
            )}

            {initial.canManageApiKeys && (
                <WorkspaceApiKeysSection
                    workspaceName={workspace.name}
                    initialKeys={initial.apiKeys}
                />
            )}

            {initial.canDelete && <WorkspaceDeleteSection workspaceName={workspace.name} />}
        </div>
    )
}
