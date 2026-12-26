"use server"
import { getServerTranslations } from "@/lib/i18n/server"

import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:workspace")
import { getActor } from "@/lib/access"
import { mailDeliveryAvailable } from "@/lib/smtp"
import {
    canCreateInWorkspace,
    clearCurrentWorkspaceCookie,
    deleteWorkspaceAndContent,
    folderListWhere,
    getWorkspaceContext,
    setCurrentWorkspaceCookie,
    watchViewerFor,
    workspaceRoleFor,
} from "@/lib/workspace"
import {
    assignableWorkspaceRoles,
    canChangeWorkspaceRole,
    canRemoveWorkspaceMember,
    workspaceRoleHas,
    WorkspaceRole,
} from "@/lib/workspace-roles"
import { Permission } from "@/lib/permission-map"
import { isPrismaError } from "@/lib/prisma-errors"
import { listApiKeysForWorkspace } from "@/lib/api-key"
import { FolderVisibility } from "@/lib/folder-visibility"
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path"
import { relativeTimeLabel } from "@/lib/relative-time"
import { videoThumbnailUrl } from "@/lib/thumbnail-storage"
import { hasVideoSearch, parseVideoSearchQuery, videoSearchWhere } from "@/lib/video-search"
import { visibleVideoWhere } from "@/lib/video-visibility"
import { currentWithRole, failure, NAME_MAX, revalidateWorkspacePages } from "@/lib/workspace-action-helpers"

/** Returns the signed-in user's active workspace, membership list, and upload/folder creation flags for the navigation bar. */
export async function fetchWorkspaceNav() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context) return null
    return {
        current: context.current,
        workspaces: context.workspaces,
        canUpload: canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE),
        canCreateFolder: canCreateInWorkspace(actor, context.current.role, Permission.FOLDER_CREATE),
    }
}

/** Switches the signed-in user's active workspace cookie after verifying membership and revalidates the root layout. */
export async function switchWorkspace(workspaceId: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return failure(t("server.common.signInFirst"))
    const role = await workspaceRoleFor(actor.id, workspaceId)
    if (!role) return failure(t("server.workspace.notMember"))
    await setCurrentWorkspaceCookie(workspaceId)
    const workspace = await db.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } })
    await recordAuditLog({
        scope: AuditScope.USER,
        action: "workspace.switch",
        actorId: actor.id,
        targetType: "workspace",
        targetId: workspaceId,
        targetLabel: workspace?.name ?? null,
    })
    log.info("Workspace switched", { event: "workspace.switched", userId: actor.id, workspaceId })
    revalidateWorkspacePages()
    return { ok: true as const }
}

/**
 * Loads members, active invites, workspace API keys, and role-based capability flags for the current workspace settings page.
 * `searchQuery` (see `parseVideoSearch`) narrows the video list for `/workspace/content`.
 */
export async function fetchWorkspaceSettings(searchQuery = "") {
    const current = await currentWithRole()
    if (!current) return null
    const { locale } = await getServerTranslations()
    const { actor, workspace } = current
    const role = workspace.role

    const canManageApiKeys = role === WorkspaceRole.OWNER || role === WorkspaceRole.ADMIN
    const viewer = await watchViewerFor(actor)
    const search = parseVideoSearchQuery(searchQuery)

    const [members, invites, apiKeys, videos, folders] = await Promise.all([
        db.workspaceMember.findMany({
            where: { workspaceId: workspace.id },
            orderBy: { createdAt: "asc" },
            select: { role: true, createdAt: true, user: { select: { id: true, name: true, username: true, email: true, image: true } } },
        }),
        workspaceRoleHas(role, "INVITE_MANAGE")
            ? db.workspaceInvite.findMany({
                where: { workspaceId: workspace.id, revokedAt: null, acceptedAt: null, expiresAt: { gt: new Date() } },
                orderBy: { createdAt: "desc" },
                select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
            })
            : Promise.resolve([]),
        canManageApiKeys ? listApiKeysForWorkspace(workspace.id) : Promise.resolve([]),
        db.video.findMany({
            where: { AND: [{ workspaceId: workspace.id }, visibleVideoWhere(viewer), videoSearchWhere(search)] },
            orderBy: { createdAt: "desc" },
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
                tags: {
                    include: { tag: { select: { name: true } } },
                    orderBy: { tag: { name: "asc" } },
                },
            },
        }),
        db.folder.findMany({
            where: folderListWhere(workspace.id, actor.id, role),
            orderBy: { updatedAt: "desc" },
            include: {
                _count: { select: { Video: true, members: true } },
                members: { where: { userId: actor.id }, select: { userId: true } },
            },
        }),
    ])

    return {
        workspace: { id: workspace.id, name: workspace.name, role, isOwner: workspace.ownerId === actor.id },
        canRename: workspaceRoleHas(role, "WORKSPACE_RENAME"),
        canInvite: workspaceRoleHas(role, "INVITE_MANAGE"),
        canManageApiKeys,
        apiKeys,
        canDelete: workspaceRoleHas(role, "WORKSPACE_DELETE") && workspace.ownerId === actor.id,
        searching: hasVideoSearch(search),
        assignableRoles: assignableWorkspaceRoles(role),
        emailAvailable: workspaceRoleHas(role, "INVITE_MANAGE") ? await mailDeliveryAvailable() : false,
        members: members.map((member) => ({
            userId: member.user.id,
            name: member.user.name,
            username: member.user.username,
            email: member.user.email,
            image: member.user.image,
            role: member.role,
            joinedAt: member.createdAt.toISOString(),
            isYou: member.user.id === actor.id,
            canChangeRole: member.user.id !== actor.id && member.role !== WorkspaceRole.OWNER
                && assignableWorkspaceRoles(role).some((next) => canChangeWorkspaceRole(role, member.role, next)),
            canRemove: member.user.id !== actor.id && canRemoveWorkspaceMember(role, member.role),
        })),
        invites: invites.map((invite) => ({
            id: invite.id,
            email: invite.email,
            role: invite.role,
            expiresAt: invite.expiresAt.toISOString(),
            createdAt: invite.createdAt.toISOString(),
        })),
        videos: videos.map((video) => ({
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            visibility: video.visibility,
            isProcessing: video.isProcessing,
            isReady: video.isReady,
            folderId: video.folderID,
            folderName: video.folder?.name ?? null,
            ownerName: video.owner?.name || video.owner?.email || null,
            tags: video.tags.map((entry) => entry.tag.name),
            thumbnailSrc: videoThumbnailUrl(video) ?? placeholderThumbnailUrl,
            createdAt: video.createdAt.toISOString(),
            createdLabel: relativeTimeLabel(video.createdAt, undefined, locale),
        })),
        folders: folders.map((folder) => ({
            id: folder.id,
            publicId: folder.publicId,
            name: folder.name,
            visibility: folder.visibility,
            videoCount: folder._count.Video,
            memberCount: folder._count.members,
            locked: folder.members.length === 0 && folder.visibility !== FolderVisibility.WORKSPACE,
            createdAt: folder.createdAt.toISOString(),
        })),
    }
}

/** Renames the current workspace (Owner or Admin only) and revalidates the root layout. */
export async function renameWorkspace(name: string) {
    const { t } = await getServerTranslations()
    const trimmed = name.trim()
    if (!trimmed) return failure(t("server.workspace.enterName"))
    if (trimmed.length > NAME_MAX) return failure(t("server.workspace.nameMax", { max: NAME_MAX }))

    const current = await currentWithRole()
    if (!current || !workspaceRoleHas(current.workspace.role, "WORKSPACE_RENAME")) {
        return failure(t("server.workspace.cannotRename"))
    }
    try {
        await db.workspace.update({ where: { id: current.workspace.id }, data: { name: trimmed } })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.workspace.notFound"))
        throw error
    }
    log.info("Workspace renamed", { event: "workspace.renamed", userId: current.actor.id, workspaceId: current.workspace.id })
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.update",
        actorId: current.actor.id,
        workspaceId: current.workspace.id,
        targetType: "workspace",
        targetId: current.workspace.id,
        targetLabel: trimmed,
        metadata: { from: current.workspace.name },
    })
    revalidateWorkspacePages()
    return { ok: true as const, message: t("server.workspace.renamed") }
}

/** Permanently deletes the current workspace and all of its folders, videos, and files; restricted to the workspace Owner after exact name confirmation. */
export async function deleteWorkspace(confirmName: string) {
    const { t } = await getServerTranslations()
    const current = await currentWithRole()
    if (!current) return failure(t("server.common.signInFirst"))
    const { actor, workspace } = current
    if (workspace.ownerId !== actor.id || !workspaceRoleHas(workspace.role, "WORKSPACE_DELETE")) {
        return failure(t("server.workspace.onlyOwnerDelete"))
    }
    if (confirmName.trim() !== workspace.name) {
        return failure(t("server.workspace.typeNameToConfirm"))
    }

    const deleted = await deleteWorkspaceAndContent(workspace.id)
    if ("error" in deleted) return failure(deleted.error)

    await clearCurrentWorkspaceCookie()
    log.info("Workspace deleted", { event: "workspace.deleted", userId: current.actor.id, workspaceId: current.workspace.id })
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "workspace.delete",
        actorId: actor.id,
        targetType: "workspace",
        targetId: workspace.id,
        targetLabel: workspace.name,
    })
    revalidateWorkspacePages()
    return { ok: true as const, message: t("server.workspace.deleted", { name: workspace.name }) }
}
