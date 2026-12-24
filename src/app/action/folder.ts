"use server"
import { ROUTES } from "@/lib/routes"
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
    const trimmed = name.trim()
    if (!trimmed) return failure("Enter a folder name")
    if (!isFolderVisibility(visibility)) return failure("Choose a valid privacy setting")

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context || !canCreateInWorkspace(actor, context.current.role, Permission.FOLDER_CREATE)) {
        return failure("You do not have permission to create folders in this workspace")
    }
    const workspaceId = context.current.id

    const clash = await db.folder.findFirst({ where: { workspaceId, name: trimmed }, select: { id: true } })
    if (clash) return failure("A folder with that name already exists in this workspace")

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

    log.info("Folder created", { event: "folder.created", userId: actor.id, workspaceId, folderId: folder.id, visibility })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.home)
    return { message: "Folder created", folder: toFolderRecord(folder) }
}

/** Updates a folder's privacy setting (creator or folder admin in the folder's workspace only) and revalidates folder, home, and upload pages. */
export async function updateFolderVisibility(folderId: number, visibility: FolderVisibility) {
    if (!isFolderVisibility(visibility)) return failure("Choose a valid privacy setting")

    const actor = await getActor()
    if (!actor.id) return failure("Sign in to update folder privacy")

    const folder = await db.folder.findUnique({
        where: { id: folderId },
        select: { id: true, publicId: true, ownerId: true, workspaceId: true },
    })
    if (!folder) return failure("Folder not found")
    const role = await workspaceRoleFor(actor.id, folder.workspaceId)
    if (!role) return failure("Only the folder creator or a folder admin can change its privacy")
    const isCreator = folder.ownerId === actor.id
    const membership = isCreator
        ? null
        : await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId: actor.id } },
            select: { role: true },
        })
    if (!isCreator && membership?.role !== FolderMemberRole.ADMIN) {
        return failure("Only the folder creator or a folder admin can change its privacy")
    }

    await db.folder.update({
        where: { id: folderId },
        data: { visibility },
    })

    log.info("Folder visibility updated", { event: "folder.updated", userId: actor.id, folderId, visibility })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(folder.publicId))
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.upload)
    return { ok: true as const, visibility }
}

/** Deletes a folder (creator or workspace Owner only), moving its videos to the workspace root and turning Folder-scope videos Private without moving files. */
export async function deleteFolder(id: number) {
    try {
        const actor = await getActor()
        const folder = await db.folder.findUnique({ where: { id } })
        const role = folder ? await workspaceRoleFor(actor.id, folder.workspaceId) : null
        if (!folder || !canDeleteFolder(actor, folder, role)) {
            return failure("Permission denied")
        }

        const released = await deleteFolderAndReleaseVideos(id)
        if ("error" in released) return failure(released.error)

        log.info("Folder deleted", { event: "folder.deleted", userId: actor.id, folderId: id })
        revalidatePath(ROUTES.folders)
        revalidatePath(ROUTES.folder(released.folderPublicId))
        revalidatePath(ROUTES.home)
        revalidatePath(ROUTES.explore)
        revalidatePath(ROUTES.admin)
        for (const publicId of released.videoPublicIds) revalidatePath(ROUTES.video(publicId))
        return {
            message: released.videoPublicIds.length > 0
                ? "Folder deleted. Videos in it are now outside the folder, and folder-only videos are now private."
                : "Folder deleted successfully",
        }
    } catch (error) {
        log.error("Failed to delete folder", { err: error })
        return failure("Failed to delete folder")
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
            canManage: folder.ownerId === actorId || folder.members.some((m) => m.role === FolderMemberRole.ADMIN),
            memberCount: folder._count.members,
            videoCount: videoCounts[index],
            canDelete: canDeleteFolder(actor, folder, role),
        })),
    }
}

/** Loads a folder for member management, verifying the signed-in actor is a member and resolving creator/admin privileges. */
async function folderForMembers(folderId: number) {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to manage folder members" }
    const folder = await db.folder.findUnique({
        where: { id: folderId },
        select: { id: true, publicId: true, ownerId: true, workspaceId: true, visibility: true },
    })
    if (!folder || !(await isFolderMember(actor.id, folder.id))) return { error: "Folder not found" }
    const inWorkspace = (await workspaceRoleFor(actor.id, folder.workspaceId)) != null
    const isCreator = folder.ownerId === actor.id && inWorkspace
    const membership = !isCreator && inWorkspace
        ? await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId: actor.id } },
            select: { role: true },
        })
        : null
    const isAdmin = membership?.role === FolderMemberRole.ADMIN
    return { error: null, actorId: actor.id, folder, isCreator, canManage: isCreator || isAdmin }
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
    if (!isFolderMemberRole(role)) return failure("Choose a valid folder role")

    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.canManage) return failure("Only the folder creator or a folder admin can change its members")
    if (role === FolderMemberRole.ADMIN && !found.isCreator) {
        return failure("Only the folder creator can add folder admins")
    }
    if (found.folder.visibility !== FolderVisibility.INVITATION && role !== FolderMemberRole.ADMIN) {
        return failure("Switch folder privacy to Invitation to invite workspace members")
    }

    const trimmed = userIdOrUsername.trim()
    if (!trimmed) return failure("Choose a workspace member or enter a username")

    const normalizedUsername = trimmed.replace(/^@/, "").toLowerCase()
    const target = await db.user.findFirst({
        where: { OR: [{ id: trimmed }, { username: normalizedUsername }] },
        select: { id: true },
    })
    if (!target) return failure("User not found")
    const userId = target.id

    const inWorkspace = await workspaceRoleFor(userId, found.folder.workspaceId)
    if (!inWorkspace) return failure("Only members of this workspace can join its folders")

    await db.folderMember.upsert({
        where: { folderId_userId: { folderId, userId } },
        update: found.isCreator ? { role } : {},
        create: { folderId, userId, role },
    })
    log.info("Folder member added", { event: "folder.member_added", actorId: found.actorId, folderId, targetUserId: userId, role })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}

/** Promotes or demotes an existing folder member's role; restricted to the folder creator and cannot change the creator's own role. */
export async function setFolderMemberRole(folderId: number, userId: string, role: FolderMemberRole) {
    if (!isFolderMemberRole(role)) return failure("Choose a valid folder role")

    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.isCreator) return failure("Only the folder creator can change folder admin roles")
    if (userId === found.folder.ownerId) return failure("The folder creator's role cannot be changed")

    const existing = await db.folderMember.findUnique({
        where: { folderId_userId: { folderId, userId } },
        select: { userId: true },
    })
    if (!existing) return failure("Member not found in this folder")

    await db.folderMember.update({
        where: { folderId_userId: { folderId, userId } },
        data: { role },
    })
    log.info("Folder member role updated", { event: "folder.member_role_changed", actorId: found.actorId, folderId, targetUserId: userId, role })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    return { ok: true as const, role }
}

/** Removes a member from a folder; creator and folder admins can remove regular members, only the creator can remove folder admins, and the creator cannot be removed. */
export async function removeFolderMember(folderId: number, userId: string) {
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.canManage) return failure("Only the folder creator or a folder admin can change its members")
    if (userId === found.folder.ownerId) return failure("The folder creator stays a member")

    if (!found.isCreator) {
        const target = await db.folderMember.findUnique({
            where: { folderId_userId: { folderId, userId } },
            select: { role: true },
        })
        if (target?.role === FolderMemberRole.ADMIN) {
            return failure("Only the folder creator can remove a folder admin")
        }
    }

    await db.folderMember.deleteMany({ where: { folderId, userId } })
    log.info("Folder member removed", { event: "folder.member_removed", actorId: found.actorId, folderId, targetUserId: userId })
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(found.folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}
