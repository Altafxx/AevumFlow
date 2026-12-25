"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:folder");
import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { getActor } from "@/lib/access";
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release";
import { FolderMemberRole, isFolderMemberRole } from "@/lib/folder-roles";
import { DEFAULT_FOLDER_VISIBILITY, FolderVisibility, isFolderVisibility } from "@/lib/folder-visibility";
import { Permission, roleHasPermission } from "@/lib/permission-map";
import { visibleVideoWhere } from "@/lib/video-visibility";
import { workspaceRoleHas } from "@/lib/workspace-roles";
import {
    accessibleFolderWhere,
    canAccessFolder,
    canCreateInWorkspace,
    canDeleteFolder,
    folderListWhere,
    getWorkspaceContext,
    isFolderMember,
    watchViewerFor,
    workspaceRoleFor,
} from "@/lib/workspace";

function failure(error: string) {
    return { error }
}

function toFolderRecord(folder: {
    id: number
    publicId: string
    name: string
    path: string
    visibility: FolderVisibility
    ownerId: string | null
    createdAt: Date
}) {
    return {
        id: folder.id,
        publicId: folder.publicId,
        name: folder.name,
        path: folder.path,
        visibility: folder.visibility,
        ownerId: folder.ownerId,
        createdAt: folder.createdAt.toISOString(),
    }
}

const folderFields = { id: true, publicId: true, name: true, path: true, visibility: true, ownerId: true, createdAt: true } as const

/** Folders in the current workspace that the signed-in user can access. */
export async function fetchFolders() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.FOLDER_READ)) return []
    const context = await getWorkspaceContext(actor)
    if (!context) return []

    const folders = await db.folder.findMany({
        where: { workspaceId: context.current.id, ...accessibleFolderWhere(actor.id) },
        orderBy: { createdAt: "desc" },
        select: folderFields,
    })
    return folders.map(toFolderRecord)
}

/** Creates a folder in the current workspace with a unique name, adds the creator as a member, and revalidates folder and home pages. */
export async function createFolder(name: string, visibility: FolderVisibility = DEFAULT_FOLDER_VISIBILITY) {
    const { t } = await getServerTranslations()
    const trimmed = name.trim()
    if (!trimmed) return failure(t("server.folder.enterName"))
    if (!isFolderVisibility(visibility)) return failure(t("server.common.chooseValidPrivacy"))

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context || !canCreateInWorkspace(actor, context.current.role, Permission.FOLDER_CREATE)) {
        return failure(t("server.folder.noCreatePermission"))
    }
    const workspaceId = context.current.id

    const clash = await db.folder.findFirst({ where: { workspaceId, name: trimmed }, select: { id: true } })
    if (clash) return failure(t("server.folder.nameTaken"))

    const path = `/${workspaceId}/${randomUUID()}`

    const folder = await db.folder.create({
        data: {
            name: trimmed,
            path,
            visibility,
            workspaceId,
            ownerId: actor.id,
            members: { create: { userId: actor.id } },
        },
        select: folderFields,
    })

    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "folder.create",
        actorId: actor.id,
        workspaceId,
        targetType: "folder",
        targetId: folder.id,
        targetLabel: trimmed,
        metadata: { visibility },
    })
    log.info("Folder created", { event: "folder.created", userId: actor.id, workspaceId, folderId: folder.id, visibility })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.home)
    return { message: t("server.folder.created"), folder: toFolderRecord(folder) }
}

/** Updates a folder's privacy setting (creator or folder admin in the folder's workspace only) and revalidates folder, home, and upload pages. */
export async function updateFolderVisibility(folderId: number, visibility: FolderVisibility) {
    const { t } = await getServerTranslations()
    if (!isFolderVisibility(visibility)) return failure(t("server.common.chooseValidPrivacy"))

    const actor = await getActor()
    if (!actor.id) return failure(t("server.folder.signInPrivacy"))

    const folder = await db.folder.findUnique({
        where: { id: folderId },
        select: { id: true, publicId: true, ownerId: true, workspaceId: true, name: true, visibility: true },
    })
    if (!folder) return failure(t("server.common.folderNotFound"))
    const role = await workspaceRoleFor(actor.id, folder.workspaceId)
    if (!role || !workspaceRoleHas(role, "CONTENT_CREATE")) return failure(t("server.folder.onlyManagersPrivacy"))
    const isCreator = folder.ownerId === actor.id
    const membership = isCreator
        ? null
        : await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId: actor.id } },
            select: { role: true },
        })
    if (!isCreator && membership?.role !== FolderMemberRole.ADMIN) {
        return failure(t("server.folder.onlyManagersPrivacy"))
    }

    await db.folder.update({
        where: { id: folderId },
        data: { visibility },
    })

    if (folder.visibility !== visibility) {
        await recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "folder.access_update",
            actorId: actor.id,
            workspaceId: folder.workspaceId,
            targetType: "folder",
            targetId: folder.id,
            targetLabel: folder.name,
            metadata: { visibility, from: folder.visibility },
        })
    }
    log.info("Folder visibility updated", { event: "folder.updated", userId: actor.id, folderId, visibility })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(folder.publicId))
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.upload)
    return { ok: true as const, visibility }
}

/** Deletes a folder (creator or workspace Owner only), moving its videos to the workspace root and turning Folder-scope videos Private without moving files. */
export async function deleteFolder(id: number) {
    const { t } = await getServerTranslations()
    try {
        const actor = await getActor()
        const folder = await db.folder.findUnique({ where: { id } })
        const role = folder ? await workspaceRoleFor(actor.id, folder.workspaceId) : null
        if (!folder || !canDeleteFolder(actor, folder, role)) {
            return failure(t("server.common.permissionDenied"))
        }

        const released = await deleteFolderAndReleaseVideos(id, t)
        if ("error" in released) return failure(released.error)

        await recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "folder.delete",
            actorId: actor.id,
            workspaceId: folder.workspaceId,
            targetType: "folder",
            targetId: id,
            targetLabel: folder.name,
            metadata: { releasedVideos: released.videoPublicIds.length },
        })
        log.info("Folder deleted", { event: "folder.deleted", userId: actor.id, folderId: id })
        revalidatePath(ROUTES.folders)
        revalidatePath(ROUTES.folder(released.folderPublicId))
        revalidatePath(ROUTES.home)
        revalidatePath(ROUTES.explore)
        revalidatePath(ROUTES.admin)
        for (const publicId of released.videoPublicIds) revalidatePath(ROUTES.video(publicId))
        return {
            message: released.videoPublicIds.length > 0
                ? t("server.folder.deletedWithVideos")
                : t("server.folder.deleted"),
        }
    } catch (error) {
        log.error("Failed to delete folder", { err: error })
        return failure(t("server.folder.deleteFailed"))
    }
}

/** Members see their folders. The workspace Owner also sees the others, locked. */
export async function fetchFoldersWithStats() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context || !roleHasPermission(actor.role, Permission.FOLDER_READ)) {
        return { workspace: null, canCreate: false, folders: [] }
    }
    const actorId = actor.id
    const role = context.current.role

    const [folders, viewer] = await Promise.all([
        db.folder.findMany({
            where: folderListWhere(context.current.id, actorId, role),
            orderBy: { createdAt: "desc" },
            select: {
                ...folderFields,
                members: { where: { userId: actorId }, select: { userId: true, role: true } },
                _count: { select: { members: true } },
            },
        }),
        watchViewerFor(actor),
    ])

    const videoCounts = await Promise.all(folders.map((folder) => canAccessFolder(actorId, folder)
        ? db.video.count({ where: { AND: [{ folderID: folder.id }, visibleVideoWhere(viewer)] } })
        : Promise.resolve(0)))

    return {
        workspace: { id: context.current.id, name: context.current.name, role },
        canCreate: canCreateInWorkspace(actor, role, Permission.FOLDER_CREATE),
        folders: folders.map((folder, index) => ({
            ...toFolderRecord(folder),
            locked: !canAccessFolder(actorId, folder),
            isCreator: folder.ownerId === actorId,
            canManage: (folder.ownerId === actorId || folder.members.some((m) => m.role === FolderMemberRole.ADMIN)) &&
                workspaceRoleHas(role, "CONTENT_CREATE"),
            memberCount: folder._count.members,
            videoCount: videoCounts[index],
            canDelete: canDeleteFolder(actor, folder, role),
        })),
    }
}

/** Loads a folder for member management, verifying the signed-in actor is a member and resolving creator/admin privileges. */
async function folderForMembers(folderId: number) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.folder.signInMembers") }
    const folder = await db.folder.findUnique({
        where: { id: folderId },
        select: { id: true, publicId: true, ownerId: true, workspaceId: true, visibility: true, name: true },
    })
    if (!folder || !(await isFolderMember(actor.id, folder.id))) return { error: t("server.common.folderNotFound") }
    const workspaceRole = await workspaceRoleFor(actor.id, folder.workspaceId)
    const inWorkspace = workspaceRole != null
    const isCreator = folder.ownerId === actor.id && inWorkspace
    const membership = !isCreator && inWorkspace
        ? await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId: actor.id } },
            select: { role: true },
        })
        : null
    const isAdmin = membership?.role === FolderMemberRole.ADMIN
    // A creator or admin demoted to Viewer keeps seeing the folder but loses management rights.
    const canEdit = workspaceRoleHas(workspaceRole, "CONTENT_CREATE")
    return { error: null, actorId: actor.id, folder, isCreator, canEdit, canManage: (isCreator || isAdmin) && canEdit }
}

/** Any member can see who else is in the folder. Creator and folder admins get the people they can add. */
export async function fetchFolderMembers(folderId: number) {
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)

    const [members, workspaceMembers] = await Promise.all([
        db.folderMember.findMany({
            where: { folderId },
            orderBy: { createdAt: "asc" },
            select: {
                role: true,
                user: { select: { id: true, name: true, username: true, email: true } },
            },
        }),
        found.canManage
            ? db.workspaceMember.findMany({
                where: { workspaceId: found.folder.workspaceId, user: { folderMemberships: { none: { folderId } } } },
                orderBy: { createdAt: "asc" },
                select: { user: { select: { id: true, name: true, username: true, email: true } } },
            })
            : Promise.resolve([]),
    ])

    return {
        canManage: found.canManage,
        isCreator: found.isCreator,
        members: members.map(({ role, user }) => ({
            ...user,
            role: role as FolderMemberRole,
            isCreator: user.id === found.folder.ownerId,
        })),
        candidates: workspaceMembers.map(({ user }) => user),
    }
}

/** Adds a workspace member to a folder by user ID or username; only the creator can add folder admins, and regular invites require Invitation privacy. */
export async function addFolderMember(
    folderId: number,
    userIdOrUsername: string,
    role: FolderMemberRole = FolderMemberRole.MEMBER,
) {
    const { t } = await getServerTranslations()
    if (!isFolderMemberRole(role)) return failure(t("server.folder.chooseValidRole"))

    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.canManage) return failure(t("server.folder.onlyManagersMembers"))
    if (role === FolderMemberRole.ADMIN && !found.isCreator) {
        return failure(t("server.folder.onlyCreatorAddAdmins"))
    }
    if (found.folder.visibility !== FolderVisibility.INVITATION && role !== FolderMemberRole.ADMIN) {
        return failure(t("server.folder.switchToInvitation"))
    }

    const trimmed = userIdOrUsername.trim()
    if (!trimmed) return failure(t("server.folder.chooseMember"))

    const normalizedUsername = trimmed.replace(/^@/, "").toLowerCase()
    const target = await db.user.findFirst({
        where: { OR: [{ id: trimmed }, { username: normalizedUsername }] },
        select: { id: true },
    })
    if (!target) return failure(t("server.folder.userNotFound"))
    const userId = target.id

    const inWorkspace = await workspaceRoleFor(userId, found.folder.workspaceId)
    if (!inWorkspace) return failure(t("server.folder.onlyWorkspaceMembers"))

    await db.folderMember.upsert({
        where: { folderId_userId: { folderId, userId } },
        update: found.isCreator ? { role } : {},
        create: { folderId, userId, role },
    })
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "folder.member_add",
        actorId: found.actorId,
        workspaceId: found.folder.workspaceId,
        targetType: "user",
        targetId: userId,
        metadata: { folderId, folderName: found.folder.name, role },
    })
    log.info("Folder member added", { event: "folder.member_added", actorId: found.actorId, folderId, targetUserId: userId, role })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}

/** Promotes or demotes an existing folder member's role; restricted to the folder creator and cannot change the creator's own role. */
export async function setFolderMemberRole(folderId: number, userId: string, role: FolderMemberRole) {
    const { t } = await getServerTranslations()
    if (!isFolderMemberRole(role)) return failure(t("server.folder.chooseValidRole"))

    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.isCreator) return failure(t("server.folder.onlyCreatorRoles"))
    if (!found.canEdit) return failure(t("server.folder.onlyManagersMembers"))
    if (userId === found.folder.ownerId) return failure(t("server.folder.creatorRoleFixed"))

    const existing = await db.folderMember.findUnique({
        where: { folderId_userId: { folderId, userId } },
        select: { userId: true },
    })
    if (!existing) return failure(t("server.folder.memberNotFound"))

    await db.folderMember.update({
        where: { folderId_userId: { folderId, userId } },
        data: { role },
    })
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "folder.member_role",
        actorId: found.actorId,
        workspaceId: found.folder.workspaceId,
        targetType: "user",
        targetId: userId,
        metadata: { folderId, folderName: found.folder.name, role },
    })
    log.info("Folder member role updated", { event: "folder.member_role_changed", actorId: found.actorId, folderId, targetUserId: userId, role })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    return { ok: true as const, role }
}

/** Removes a member from a folder; creator and folder admins can remove regular members, only the creator can remove folder admins, and the creator cannot be removed. */
export async function removeFolderMember(folderId: number, userId: string) {
    const { t } = await getServerTranslations()
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.canManage) return failure(t("server.folder.onlyManagersMembers"))
    if (userId === found.folder.ownerId) return failure(t("server.folder.creatorStays"))

    if (!found.isCreator) {
        const target = await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId } },
            select: { role: true },
        })
        if (target?.role === FolderMemberRole.ADMIN) {
            return failure(t("server.folder.onlyCreatorRemoveAdmin"))
        }
    }

    await db.folderMember.deleteMany({ where: { folderId, userId } })
    await recordAuditLog({
        scope: AuditScope.WORKSPACE,
        action: "folder.member_remove",
        actorId: found.actorId,
        workspaceId: found.folder.workspaceId,
        targetType: "user",
        targetId: userId,
        metadata: { folderId, folderName: found.folder.name },
    })
    log.info("Folder member removed", { event: "folder.member_removed", actorId: found.actorId, folderId, targetUserId: userId })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}

/** The folders page data, as returned by `fetchFoldersWithStats`. */
export type FoldersPageData = Awaited<ReturnType<typeof fetchFoldersWithStats>>
