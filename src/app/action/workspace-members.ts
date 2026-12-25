"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:workspace")
import { clearCurrentWorkspaceCookie, leaveWorkspaceRows, workspaceRoleFor } from "@/lib/workspace"
import { canChangeWorkspaceRole, canRemoveWorkspaceMember, isWorkspaceRole } from "@/lib/workspace-roles"
import { isPrismaError } from "@/lib/prisma-errors"
import { currentWithRole, failure, revalidateWorkspacePages } from "@/lib/workspace-action-helpers"

/** Changes another member's workspace role within the actor's ceiling (below the actor's role, up to the actor's own role) and revalidates workspace settings. */
export async function changeWorkspaceMemberRole(userId: string, nextRole: string) {
    const { t } = await getServerTranslations()
    if (!isWorkspaceRole(nextRole)) return failure(t("server.common.chooseValidRole"))
    const current = await currentWithRole()
    if (!current) return failure(t("server.common.signInFirst"))
    if (userId === current.actor.id) return failure(t("server.common.cannotChangeOwnRole"))

    const workspaceId = current.workspace.id
    const target = await workspaceRoleFor(userId, workspaceId)
    const actorRole = await workspaceRoleFor(current.actor.id, workspaceId)
    if (!target || !actorRole) return failure(t("server.workspace.memberNotFound"))
    if (!canChangeWorkspaceRole(actorRole, target, nextRole)) {
        return failure(t("server.workspace.roleCeiling"))
    }

    try {
        await db.workspaceMember.update({
            where: { workspaceId_userId: { workspaceId, userId } },
            data: { role: nextRole },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.workspace.memberNotFound"))
        throw error
    }
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.member_role",
        actorId: current.actor.id,
        workspaceId,
        targetType: "user",
        targetId: userId,
        metadata: { role: nextRole, from: target },
    })
    log.info("Workspace member role updated", { event: "workspace.member_role_changed", actorId: current.actor.id, workspaceId: current.workspace.id, targetUserId: userId, role: nextRole })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: t("server.workspace.roleUpdated") }
}

/** Removes a lower-ranked member from the current workspace along with their folder memberships in it, then revalidates workspace settings. */
export async function removeWorkspaceMember(userId: string) {
    const { t } = await getServerTranslations()
    const current = await currentWithRole()
    if (!current) return failure(t("server.common.signInFirst"))
    if (userId === current.actor.id) return failure(t("server.workspace.useLeave"))

    const workspaceId = current.workspace.id
    const target = await workspaceRoleFor(userId, workspaceId)
    const actorRole = await workspaceRoleFor(current.actor.id, workspaceId)
    if (!target || !actorRole) return failure(t("server.workspace.memberNotFound"))
    if (!canRemoveWorkspaceMember(actorRole, target)) {
        return failure(t("server.workspace.removeBelowRole"))
    }

    await leaveWorkspaceRows(workspaceId, userId)
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.member_remove",
        actorId: current.actor.id,
        workspaceId,
        targetType: "user",
        targetId: userId,
    })
    log.info("Workspace member removed", { event: "workspace.member_removed", actorId: current.actor.id, workspaceId, targetUserId: userId })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: t("server.workspace.memberRemoved") }
}

/** Removes the signed-in non-owner from the current workspace and its folders, clears the workspace cookie, and revalidates the root layout. */
export async function leaveWorkspace() {
    const { t } = await getServerTranslations()
    const current = await currentWithRole()
    if (!current) return failure(t("server.common.signInFirst"))
    if (current.workspace.ownerId === current.actor.id) {
        return failure(t("server.workspace.ownerCannotLeave"))
    }

    await leaveWorkspaceRows(current.workspace.id, current.actor.id)
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.member_leave",
        actorId: current.actor.id,
        workspaceId: current.workspace.id,
    })
    await clearCurrentWorkspaceCookie()
    log.info("Workspace left", { event: "workspace.left", userId: current.actor.id, workspaceId: current.workspace.id })
    revalidateWorkspacePages()
    return { ok: true as const, message: t("server.workspace.left", { name: current.workspace.name }) }
}
