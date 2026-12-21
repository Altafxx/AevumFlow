"use server"
import { db } from "@/lib/db-client";
import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { mkdir } from "fs/promises";
import { join } from "path";
import { getActor } from "@/lib/access";
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release";
import { roleHasPermission } from "@/lib/permission-map";
import { visibleVideoWhere } from "@/lib/video-visibility";
import {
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
    name: string
    path: string
    ownerId: string | null
    createdAt: Date
}) {
    return {
        id: folder.id,
        name: folder.name,
        path: folder.path,
        ownerId: folder.ownerId,
        createdAt: folder.createdAt.toISOString(),
    }
}

const folderFields = { id: true, name: true, path: true, ownerId: true, createdAt: true } as const

/** Folders in the current workspace that the signed-in user is a member of. */
export async function fetchFolders() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, "FOLDER_READ")) return []
    const context = await getWorkspaceContext(actor)
    if (!context) return []

    const folders = await db.folder.findMany({
        where: { workspaceId: context.current.id, members: { some: { userId: actor.id } } },
        orderBy: { createdAt: "desc" },
        select: folderFields,
    })
    return folders.map(toFolderRecord)
}

export async function createFolder(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return failure("Enter a folder name")

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context || !canCreateInWorkspace(actor, context.current.role, "FOLDER_CREATE")) {
        return failure("You do not have permission to create folders in this workspace")
    }
    const workspaceId = context.current.id

    const clash = await db.folder.findFirst({ where: { workspaceId, name: trimmed }, select: { id: true } })
    if (clash) return failure("A folder with that name already exists in this workspace")

    const path = `/${workspaceId}/${randomUUID()}`
    const folderPath = path.replace(/^\//, "")
    try {
        await Promise.all([
            mkdir(join(process.cwd(), "data/vod", folderPath), { recursive: true }),
            mkdir(join(process.cwd(), "data/json", folderPath), { recursive: true }),
        ])
    } catch (error) {
        console.error("Failed to create folder structure:", error)
        return failure("Failed to create folder structure")
    }

    const folder = await db.folder.create({
        data: {
            name: trimmed,
            path,
            workspaceId,
            ownerId: actor.id,
            members: { create: { userId: actor.id } },
        },
        select: folderFields,
    })

    revalidatePath("/folders")
    revalidatePath("/home")
    return { message: "Folder created", folder: toFolderRecord(folder) }
}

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

        revalidatePath("/folders")
        revalidatePath("/home")
        revalidatePath("/explore")
        revalidatePath("/admin")
        for (const videoId of released.videoIds) revalidatePath(`/${videoId}`)
        return {
            message: released.videoIds.length > 0
                ? "Folder deleted. Videos in it are now outside the folder, and folder-only videos are now private."
                : "Folder deleted successfully",
        }
    } catch (error) {
        console.error("Failed to delete folder:", error)
        return failure("Failed to delete folder")
    }
}

/** Members see their folders. The workspace Owner also sees the others, locked. */
export async function fetchFoldersWithStats() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context || !roleHasPermission(actor.role, "FOLDER_READ")) {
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
                members: { where: { userId: actorId }, select: { userId: true } },
                _count: { select: { members: true } },
            },
        }),
        watchViewerFor(actor),
    ])

    const videoCounts = await Promise.all(folders.map((folder) => folder.members.length > 0
        ? db.video.count({ where: { AND: [{ folderID: folder.id }, visibleVideoWhere(viewer)] } })
        : Promise.resolve(0)))

    return {
        workspace: { id: context.current.id, name: context.current.name, role },
        canCreate: canCreateInWorkspace(actor, role, "FOLDER_CREATE"),
        folders: folders.map((folder, index) => ({
            ...toFolderRecord(folder),
            locked: folder.members.length === 0,
            isCreator: folder.ownerId === actorId,
            memberCount: folder._count.members,
            videoCount: videoCounts[index],
            canDelete: canDeleteFolder(actor, folder, role),
        })),
    }
}

async function folderForMembers(folderId: number) {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to manage folder members" }
    const folder = await db.folder.findUnique({
        where: { id: folderId },
        select: { id: true, ownerId: true, workspaceId: true },
    })
    if (!folder || !(await isFolderMember(actor.id, folder.id))) return { error: "Folder not found" }
    const isCreator = folder.ownerId === actor.id && (await workspaceRoleFor(actor.id, folder.workspaceId)) != null
    return { error: null, actorId: actor.id, folder, isCreator }
}

/** Any member can see who else is in the folder. Only the creator gets the people they can add. */
export async function fetchFolderMembers(folderId: number) {
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)

    const [members, workspaceMembers] = await Promise.all([
        db.folderMember.findMany({
            where: { folderId },
            orderBy: { createdAt: "asc" },
            select: { user: { select: { id: true, name: true, email: true } } },
        }),
        found.isCreator
            ? db.workspaceMember.findMany({
                where: { workspaceId: found.folder.workspaceId, user: { folderMemberships: { none: { folderId } } } },
                orderBy: { createdAt: "asc" },
                select: { user: { select: { id: true, name: true, email: true } } },
            })
            : Promise.resolve([]),
    ])

    return {
        canManage: found.isCreator,
        members: members.map(({ user }) => ({ ...user, isCreator: user.id === found.folder.ownerId })),
        candidates: workspaceMembers.map(({ user }) => user),
    }
}

export async function addFolderMember(folderId: number, userId: string) {
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.isCreator) return failure("Only the folder creator can change its members")

    const inWorkspace = await workspaceRoleFor(userId, found.folder.workspaceId)
    if (!inWorkspace) return failure("Only members of this workspace can join its folders")

    await db.folderMember.upsert({
        where: { folderId_userId: { folderId, userId } },
        update: {},
        create: { folderId, userId },
    })
    revalidatePath("/folders")
    revalidatePath("/home")
    return { ok: true as const }
}

export async function removeFolderMember(folderId: number, userId: string) {
    const found = await folderForMembers(folderId)
    if (found.error != null) return failure(found.error)
    if (!found.isCreator) return failure("Only the folder creator can change its members")
    if (userId === found.actorId) return failure("The folder creator stays a member")

    await db.folderMember.deleteMany({ where: { folderId, userId } })
    revalidatePath("/folders")
    revalidatePath("/home")
    return { ok: true as const }
}
