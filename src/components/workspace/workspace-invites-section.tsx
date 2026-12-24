"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Copy, Link as LinkIcon, Mail } from "lucide-react"
import { toast } from "sonner"
import { createWorkspaceInvite, revokeWorkspaceInvite } from "@/app/action/workspace-invites"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { WorkspaceConfirmButton } from "@/components/workspace/workspace-confirm-button"
import type { WorkspaceSettings } from "@/components/workspace/workspace-settings-types"
import { WorkspaceRole } from "@/lib/workspace-roles"

/** Renders the invite section: the email-or-link invite form, the newly created link, and pending invites with revoke buttons. */
export function WorkspaceInvitesSection({
    assignableRoles,
    invites,
    emailAvailable,
}: {
    assignableRoles: WorkspaceSettings["assignableRoles"]
    invites: WorkspaceSettings["invites"]
    emailAvailable: boolean
}) {
    const router = useRouter()
    const { t, locale } = useI18n()
    const roleLabel = (role: WorkspaceRole) => t(`workspace.role.${role}` as const)
    const [inviteEmail, setInviteEmail] = useState("")
    const [inviteRole, setInviteRole] = useState<WorkspaceRole>(assignableRoles.includes(WorkspaceRole.MEMBER) ? WorkspaceRole.MEMBER : assignableRoles[0] ?? WorkspaceRole.VIEWER)
    const [inviting, setInviting] = useState(false)
    const [createdLink, setCreatedLink] = useState<{ link: string; note: string } | null>(null)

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

    return (
        <SettingsSection
            title={t("workspace.invite.title")}
            description={`${emailAvailable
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
                                {assignableRoles.map((role) => (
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

                {invites.length > 0 && (
                    <div>
                        <h3 className="text-sm font-medium">{t("workspace.invite.pending")}</h3>
                        <ul className="mt-2 divide-y border-y">
                            {invites.map((pending) => (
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
                                    <WorkspaceConfirmButton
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
    )
}
