import { cookies } from "next/headers"
import { rm } from "fs/promises"
import { join } from "path"
import type { Prisma } from "@/generated/prisma/client"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"

const log = createLogger("workspace")
import type { Actor } from "@/lib/access"
import { removeStoredVideo } from "@/lib/folder-release"
import { removeThumbnail } from "@/lib/thumbnail-storage"
import { roleHasPermission, Permission } from "@/lib/permission-map"
import { FolderVisibility } from "@/lib/folder-visibility"
import type { VisibilityViewer } from "@/lib/video-visibility"
import { workspaceRoleHas, WorkspaceRole } from "@/lib/workspace-roles"

export const WORKSPACE_COOKIE = "aevumflow-workspace"

export type WorkspaceSummary = {
    id: string
    name: string
    ownerId: string
    role: WorkspaceRole
}

export type WorkspaceContext = {
    current: WorkspaceSummary
    workspaces: WorkspaceSummary[]
}

/** Builds the default display name for a user's personal workspace from their name or email prefix. */
export function personalWorkspaceName(user: { name?: string | null; email?: string | null }) {
    const label = user.name?.trim() || user.email?.trim().split("@")[0] || "My"
    return `${label}'s workspace`
}

/**
 * Creates a personal workspace owned by `userId` with an initial `OWNER` membership, or returns null if the user does not exist.
 * Pass `reason` to record the creation in the audit log.
 */
export async function createPersonalWorkspace(userId: string, reason?: "registration" | "recreated") {
    const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
    if (!user) return null
    const name = personalWorkspaceName(user)
    const workspace = await db.workspace.create({
        data: {
            name,
            ownerId: userId,
            members: { create: { userId, role: WorkspaceRole.OWNER } },
        },
        select: { id: true },
    })
    if (reason) {
        await recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "workspace.create",
            actorId: userId,
            workspaceId: workspace.id,
            targetType: "workspace",
            targetId: workspace.id,
            targetLabel: name,
            metadata: { reason },
        })
    }
    return workspace.id
}

async function listWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
    const memberships = await db.workspaceMember.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: { role: true, workspace: { select: { id: true, name: true, ownerId: true } } },
    })
    return memberships.map((membership) => ({ ...membership.workspace, role: membership.role }))
}

/** Every account owns one personal workspace; a fresh one replaces it after the owner deletes it. */
export async function getWorkspaceContext(actor: Actor): Promise<WorkspaceContext | null> {
    if (!actor.id) return null
    const actorId = actor.id

    let workspaces = await listWorkspaces(actorId)
    if (!workspaces.some((workspace) => workspace.ownerId === actorId)) {
        await createPersonalWorkspace(actorId, "recreated")
        workspaces = await listWorkspaces(actorId)
        if (workspaces.length === 0) return null
    }

    const selected = (await cookies()).get(WORKSPACE_COOKIE)?.value
    const current = workspaces.find((workspace) => workspace.id === selected)
        ?? workspaces.find((workspace) => workspace.ownerId === actorId)
        ?? workspaces[0]
    return { current, workspaces }
}

/** Persists the selected workspace ID in an httpOnly cookie (checked against membership on read). */
export async function setCurrentWorkspaceCookie(workspaceId: string) {
    ;(await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production" && (process.env.NEXTAUTH_URL ?? "").startsWith("https://"),
        maxAge: 60 * 60 * 24 * 365,
    })
}

/** Removes the current workspace selection cookie. */
export async function clearCurrentWorkspaceCookie() {
    ;(await cookies()).delete(WORKSPACE_COOKIE)
}

/** Returns the IDs of all workspaces the user belongs to, or an empty array when signed out. */
export async function memberWorkspaceIds(userId: string | null) {
    if (!userId) return []
    const memberships = await db.workspaceMember.findMany({ where: { userId }, select: { workspaceId: true } })
    return memberships.map((membership) => membership.workspaceId)
}

/** Prisma filter matching folders accessible to `userId` based on folder privacy (`WORKSPACE`, `PRIVATE` creator, or `INVITATION` member). */
export function accessibleFolderWhere(userId: string): Prisma.FolderWhereInput {
    return {
        OR: [
            { visibility: FolderVisibility.WORKSPACE },
            { visibility: FolderVisibility.PRIVATE, ownerId: userId },
            { visibility: FolderVisibility.INVITATION, members: { some: { userId } } },
        ],
    }
}

/** In-memory equivalent of `accessibleFolderWhere`: checks whether a workspace member can access a folder under its privacy setting. */
export function canAccessFolder(
    userId: string,
    folder: { visibility: FolderVisibility; ownerId: string | null; members: readonly { userId: string }[] },
) {
    if (folder.visibility === FolderVisibility.WORKSPACE) return true
    if (folder.visibility === FolderVisibility.PRIVATE) return folder.ownerId === userId
    return folder.members.some((member) => member.userId === userId)
}

/** Returns the IDs of all folders the user can access across workspaces they belong to. */
export async function memberFolderIds(userId: string | null) {
    if (!userId) return []
    const folders = await db.folder.findMany({
        where: {
            workspace: { members: { some: { userId } } },
            ...accessibleFolderWhere(userId),
        },
        select: { id: true },
    })
    return folders.map((folder) => folder.id)
}

/** Everything `canWatchVideo` and `visibleVideoWhere` need to know about the actor. */
export async function watchViewerFor(actor: Actor): Promise<VisibilityViewer> {
    const [workspaceIds, folderIds] = await Promise.all([memberWorkspaceIds(actor.id), memberFolderIds(actor.id)])
    return { id: actor.id, role: actor.role, workspaceIds, folderIds }
}

/** Returns true if `userId` belongs to the folder's workspace and satisfies the folder's privacy rules. */
export async function isFolderMember(userId: string | null, folderId: number) {
    if (!userId) return false
    const folder = await db.folder.findFirst({
        where: {
            id: folderId,
            workspace: { members: { some: { userId } } },
            ...accessibleFolderWhere(userId),
        },
        select: { id: true },
    })
    return folder != null
}

/** Removes a workspace membership along with the person's memberships of that workspace's folders. */
export async function leaveWorkspaceRows(workspaceId: string, userId: string) {
    await db.$transaction([
        db.folderMember.deleteMany({ where: { userId, folder: { workspaceId } } }),
        db.workspaceMember.deleteMany({ where: { workspaceId, userId } }),
    ])
}

/** Members open a folder. The workspace Owner also sees it in lists, locked. Nobody else sees it. */
export function folderListWhere(workspaceId: string, userId: string, role: WorkspaceRole | null): Prisma.FolderWhereInput {
    if (role === WorkspaceRole.OWNER) return { workspaceId }
    return { workspaceId, ...accessibleFolderWhere(userId) }
}

/** The folder creator (while still in its workspace) and the workspace Owner can delete a folder. Its videos move to the workspace root. */
export function canDeleteFolder(actor: Actor, folder: { ownerId: string | null }, role: WorkspaceRole | null) {
    if (!actor.id || !roleHasPermission(actor.role, Permission.FOLDER_DELETE)) return false
    return (folder.ownerId === actor.id && role != null) || role === WorkspaceRole.OWNER
}

/** Looks up a user's role in a specific workspace, or returns null if they are not a member. */
export async function workspaceRoleFor(userId: string | null, workspaceId: string): Promise<WorkspaceRole | null> {
    if (!userId) return null
    const membership = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true },
    })
    return membership?.role ?? null
}

/** Creating content needs both the account's platform role and a contributing workspace role. */
export function canCreateInWorkspace(actor: Actor, role: WorkspaceRole | null, permission: Permission) {
    return actor.id != null && roleHasPermission(actor.role, permission) && workspaceRoleHas(role, "CONTENT_CREATE")
}

/** Whether the actor uploaded or created the item and still holds a workspace role that can create content there. */
export function isContributingOwner(actor: Actor, item: { ownerId: string | null }, role: WorkspaceRole | null) {
    return actor.id != null && item.ownerId === actor.id && workspaceRoleHas(role, "CONTENT_CREATE")
}

/**
 * Uploaders keep control of their own items while they can still create content in the workspace, and
 * workspace owners and admins manage workspace content. Outside `/admin`, platform roles do not override workspace roles.
 */
export function canManageWorkspaceItem(
    actor: Actor,
    item: { ownerId: string | null },
    role: WorkspaceRole | null,
    permission: Permission,
) {
    if (!actor.id || !roleHasPermission(actor.role, permission)) return false
    if (isContributingOwner(actor, item, role)) return true
    return workspaceRoleHas(role, "CONTENT_MANAGE_ANY")
}

/** Resolves the actor's role in the item's workspace and checks whether they can manage it with `permission`. */
export async function canManageItem(
    actor: Actor,
    item: { ownerId: string | null; workspaceId: string },
    permission: Permission,
) {
    const role = await workspaceRoleFor(actor.id, item.workspaceId)
    return canManageWorkspaceItem(actor, item, role, permission)
}

/**
 * Deletes a workspace and all of its folders, videos, and versions from the database, then removes
 * stored VOD, JSON, GIF, and MinIO thumbnail files. Refuses if any video in the workspace is still processing.
 */
export async function deleteWorkspaceAndContent(workspaceId: string): Promise<{ error: string } | { ok: true; videoIds: number[] }> {
    const { t } = await getServerTranslations()
    const workspace = await db.workspace.findUnique({
        where: { id: workspaceId },
        select: {
            videos: { select: { id: true, path: true, thumbnail: true, isProcessing: true } },
            folders: { select: { path: true } },
        },
    })
    if (!workspace) return { error: t("server.workspace.notFound") }
    if (workspace.videos.some((video) => video.isProcessing)) {
        return { error: t("server.workspace.waitForProcessing") }
    }

    const videoIds = workspace.videos.map((video) => video.id)
    try {
        await db.$transaction(async (tx) => {
            await tx.videoVersion.deleteMany({ where: { videoId: { in: videoIds } } })
            await tx.video.deleteMany({ where: { workspaceId } })
            await tx.folder.deleteMany({ where: { workspaceId } })
            await tx.workspace.delete({ where: { id: workspaceId } })
        })
    } catch (error) {
        log.error("Could not delete workspace", { workspaceId, err: error })
        return { error: t("server.workspace.deleteFailed") }
    }

    for (const video of workspace.videos) {
        await removeStoredVideo(video.path)
        await removeThumbnail(video.thumbnail)
    }
    for (const folder of workspace.folders) {
        const slug = folder.path.replace(/^\//, "")
        if (!slug || slug.includes("..")) continue
        await rm(join(process.cwd(), "data", "vod", slug), { recursive: true, force: true }).catch(() => undefined)
        await rm(join(process.cwd(), "data", "json", slug), { recursive: true, force: true }).catch(() => undefined)
    }
    if (workspaceId && !workspaceId.includes("/") && !workspaceId.includes("..")) {
        await rm(join(process.cwd(), "data", "vod", workspaceId), { recursive: true, force: true }).catch(() => undefined)
        await rm(join(process.cwd(), "data", "json", workspaceId), { recursive: true, force: true }).catch(() => undefined)
    }
    return { ok: true, videoIds }
}
