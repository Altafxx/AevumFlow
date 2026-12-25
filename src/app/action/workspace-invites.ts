"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { randomBytes } from "crypto"
import { revalidatePath } from "next/cache"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:workspace")
import { getActor } from "@/lib/access"
import { normalizeEmail } from "@/lib/email-verification"
import { renderEmail } from "@/lib/email-template"
import { mailDeliveryAvailable, sendMail } from "@/lib/smtp"
import { setCurrentWorkspaceCookie, workspaceRoleFor } from "@/lib/workspace"
import {
    assignableWorkspaceRoles,
    formatWorkspaceRole,
    isWorkspaceRole,
    workspaceRoleHas,
    WorkspaceRole,
} from "@/lib/workspace-roles"
import {
    currentWithRole,
    failure,
    hashToken,
    INVITE_TTL_MS,
    inviteLink,
    isRawToken,
    revalidateWorkspacePages,
} from "@/lib/workspace-action-helpers"

/** Creates a 7-day hashed workspace invite (reusable link or single-use email/username invite) for an assignable role, emailing the link when SMTP is available. */
export async function createWorkspaceInvite(input: { role: string; email?: string }) {
    const { t } = await getServerTranslations()
    if (!isWorkspaceRole(input.role)) return failure(t("server.common.chooseValidRole"))
    const role: WorkspaceRole = input.role

    const current = await currentWithRole()
    if (!current) return failure(t("server.common.signInFirst"))
    const { actor, workspace } = current
    if (!assignableWorkspaceRoles(workspace.role).includes(role)) {
        return failure(t("server.workspace.cannotInviteRole"))
    }

    const rawTarget = input.email?.trim() ?? ""
    let email: string | null = null
    if (rawTarget) {
        if (rawTarget.startsWith("@") || !rawTarget.includes("@")) {
            const handle = rawTarget.replace(/^@/, "").toLowerCase()
            const target = await db.user.findUnique({ where: { username: handle }, select: { email: true } })
            if (!target?.email) return failure(t("server.workspace.noUsername", { handle }))
            email = normalizeEmail(target.email)
        } else {
            email = normalizeEmail(rawTarget)
        }
    }
    if (rawTarget && !email) return failure(t("server.common.enterValidEmail"))

    if (email) {
        const existing = await db.workspaceMember.findFirst({
            where: { workspaceId: workspace.id, user: { email } },
            select: { userId: true },
        })
        if (existing) return failure(t("server.workspace.alreadyMember"))
    }

    const rawToken = randomBytes(32).toString("hex")
    const invite = await db.workspaceInvite.create({
        data: {
            workspaceId: workspace.id,
            tokenHash: hashToken(rawToken),
            email,
            role,
            invitedById: actor.id,
            expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
        select: { id: true },
    })

    const link = inviteLink(rawToken)
    let emailed = false
    if (email && await mailDeliveryAvailable()) {
        try {
            const inviter = await db.user.findUnique({ where: { id: actor.id }, select: { name: true, username: true } })
            const inviterName = inviter?.name?.trim() || (inviter?.username ? `@${inviter.username}` : "Someone")
            await sendMail({
                to: email,
                subject: `You're invited to ${workspace.name} on AevumFlow`,
                ...renderEmail({
                    preheader: `${inviterName} invited you to join ${workspace.name} as ${formatWorkspaceRole(role)}.`,
                    heading: `Join ${workspace.name} on AevumFlow`,
                    paragraphs: [
                        [inviterName, " invited you to join ", { strong: workspace.name }, " as ", { strong: formatWorkspaceRole(role) }, "."],
                        ["A workspace holds shared videos and folders. Accept the invite to see what's been shared with you."],
                    ],
                    action: { label: "Accept invite", url: link },
                    expires: "Expires in 7 days",
                    note: "This invite only works for this email address. If you weren't expecting it, ignore this email.",
                    reason: "You're getting this because a workspace admin on AevumFlow invited this address.",
                }),
            })
            emailed = true
        } catch (error) {
            log.error("Workspace invite email failed", { err: error })
        }
    }

    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.invite_create",
        actorId: actor.id,
        workspaceId: workspace.id,
        targetType: "invite",
        targetId: invite.id,
        targetLabel: email,
        metadata: { role, emailed },
    })
    log.info("Workspace invite created", { event: "workspace.invite_created", actorId: current.actor.id, workspaceId: current.workspace.id, inviteId: invite.id, role: input.role, emailed })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, id: invite.id, link, emailed }
}

/** Revokes an active invite in the current workspace (Owner or Admin only) and revalidates workspace settings. */
export async function revokeWorkspaceInvite(inviteId: string) {
    const { t } = await getServerTranslations()
    const current = await currentWithRole()
    if (!current || !workspaceRoleHas(current.workspace.role, "INVITE_MANAGE")) {
        return failure(t("server.workspace.cannotManageInvites"))
    }
    const revoked = await db.workspaceInvite.updateMany({
        where: { id: inviteId, workspaceId: current.workspace.id, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (revoked.count === 0) return failure(t("server.workspace.inviteNotFound"))
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.invite_revoke",
        actorId: current.actor.id,
        workspaceId: current.workspace.id,
        targetType: "invite",
        targetId: inviteId,
    })
    log.info("Workspace invite revoked", { event: "workspace.invite_revoked", actorId: current.actor.id, workspaceId: current.workspace.id, inviteId })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: t("server.workspace.inviteRevoked") }
}

/** Validates a raw 64-hex invite token against its stored hash, returning the invite, `"expired"`, or `null` if missing, revoked, or already consumed. */
async function findUsableInvite(rawToken: string) {
    if (!isRawToken(rawToken)) return null
    const invite = await db.workspaceInvite.findUnique({
        where: { tokenHash: hashToken(rawToken) },
        select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            workspace: { select: { id: true, name: true } },
        },
    })
    if (!invite || invite.revokedAt || (invite.email && invite.acceptedAt)) return null
    if (invite.expiresAt.getTime() < Date.now()) return "expired" as const
    return invite
}

/** Previews a workspace invite token's status, target workspace, role, email-binding, and whether the current user is already a member. */
export async function previewWorkspaceInvite(rawToken: string) {
    const invite = await findUsableInvite(rawToken)
    if (!invite) return { status: "invalid" as const }
    if (invite === "expired") return { status: "expired" as const }

    const actor = await getActor()
    const alreadyMember = actor.id ? Boolean(await workspaceRoleFor(actor.id, invite.workspace.id)) : false
    return {
        status: "valid" as const,
        workspaceName: invite.workspace.name,
        role: invite.role,
        emailBound: Boolean(invite.email),
        alreadyMember,
    }
}

/** Accepts a valid workspace invite for the signed-in user (enforcing email match and single-use for email invites), switches the active workspace cookie, and revalidates the root layout. */
export async function acceptWorkspaceInvite(rawToken: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return failure(t("server.workspace.signInAccept"))
    const actorId = actor.id

    const invite = await findUsableInvite(rawToken)
    if (!invite) return failure(t("server.workspace.inviteInvalid"))
    if (invite === "expired") return failure(t("server.workspace.inviteExpired"))

    if (invite.email) {
        const user = await db.user.findUnique({ where: { id: actorId }, select: { email: true } })
        if (normalizeEmail(user?.email ?? "") !== invite.email) {
            return failure(t("server.workspace.inviteWrongEmail"))
        }
    }

    class InviteAlreadyUsedError extends Error {}
    let joined = false

    try {
        await db.$transaction(async (tx) => {
            const existing = await tx.workspaceMember.findUnique({
                where: { workspaceId_userId: { workspaceId: invite.workspace.id, userId: actorId } },
                select: { role: true },
            })
            if (!existing) {
                await tx.workspaceMember.create({
                    data: { workspaceId: invite.workspace.id, userId: actorId, role: invite.role },
                })
                joined = true
            }
            if (invite.email) {
                const claimed = await tx.workspaceInvite.updateMany({
                    where: { id: invite.id, acceptedAt: null },
                    data: { acceptedAt: new Date() },
                })
                if (claimed.count === 0) throw new InviteAlreadyUsedError()
            }
        })
    } catch (error) {
        if (error instanceof InviteAlreadyUsedError) {
            return failure(t("server.workspace.inviteInvalid"))
        }
        log.error("Could not accept invite", { err: error })
        return failure(t("server.workspace.inviteInvalid"))
    }

    await setCurrentWorkspaceCookie(invite.workspace.id)
    if (joined) {
        await recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "workspace.invite_accept",
            actorId,
            workspaceId: invite.workspace.id,
            targetType: "invite",
            targetId: invite.id,
            metadata: { role: invite.role },
        })
    }
    log.info("Workspace invite accepted", { event: "workspace.invite_accepted", userId: actor.id, workspaceId: invite.workspace.id, role: invite.role })
    revalidateWorkspacePages()
    return { ok: true as const, workspaceName: invite.workspace.name }
}
