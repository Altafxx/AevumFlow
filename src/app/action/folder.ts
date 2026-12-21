"use server"
import { db } from "@/lib/db-client";
import { Prisma } from "@/generated/prisma/client";
import { revalidatePath } from "next/cache";
import { mkdir } from "fs/promises";
import { join } from "path";
import { getActor } from "@/lib/access";
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release";
import { roleHasPermission } from "@/lib/permission-map";
import {
    canCreateInWorkspace,
    canManageItem,
    canManageWorkspaceItem,
    getWorkspaceContext,
    uniqueFolderPath,
} from "@/lib/workspace";

function failure(error: string) {
    return { error }
}

function toFolderRecord(folder: {
    id: number
    name: string
    path: string
    isPublic: boolean
    ownerId: string | null
    allowedUsers: string | null
    createdAt: Date
}) {
    return {
        id: folder.id,
        name: folder.name,
        path: folder.path,
        isPublic: folder.isPublic,
        ownerId: folder.ownerId,
        allowedUsers: folder.allowedUsers,
        createdAt: folder.createdAt.toISOString(),
    }
}

export async function fetchFolders() {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "FOLDER_READ")) return []
    const context = await getWorkspaceContext(actor)

    const folders = await db.folder.findMany({
        where: context ? { workspaceId: context.current.id } : { isPublic: true },
        orderBy: {
            createdAt: 'desc'
        },
        select: {
            id: true,
            name: true,
            path: true,
            isPublic: true,
            ownerId: true,
            allowedUsers: true,
            createdAt: true,
        }
    });

    return folders.map(toFolderRecord);
}

export async function fetchPublicFolders() {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "FOLDER_READ")) return []

    const folders = await db.folder.findMany({
        where: {
            isPublic: true
        },
        orderBy: {
            createdAt: 'desc'
        },
        select: {
            id: true,
            name: true,
            path: true,
            isPublic: true,
            ownerId: true,
            allowedUsers: true,
            createdAt: true,
        }
    });

    return folders.map(toFolderRecord);
}

export async function fetchUserFolders() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, "FOLDER_READ")) return []
    const userId = actor.id
    const context = await getWorkspaceContext(actor)

    const folders = await db.folder.findMany({
        where: {
            OR: [
                ...(context ? [{ workspaceId: context.current.id }] : []),
                { ownerId: userId },
                { isPublic: true },
                {
                    allowedUsers: {
                        contains: userId
                    }
                }
            ]
        },
        orderBy: {
            createdAt: 'desc'
        },
        select: {
            id: true,
            name: true,
            path: true,
            isPublic: true,
            ownerId: true,
            allowedUsers: true,
            createdAt: true,
        }
    });

    return folders.map(toFolderRecord);
}

export async function createFolder(name: string, isPublic: boolean = true, allowedUsers?: string[]) {
    const trimmed = name.trim()
    if (!trimmed) return failure("Enter a folder name")

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !canCreateInWorkspace(actor, context.current.role, "FOLDER_CREATE")) {
        return failure("You do not have permission to create folders in this workspace")
    }
    const ownerId = actor.id;
    const workspaceId = context.current.id;

    const clash = await db.folder.findFirst({ where: { workspaceId, name: trimmed }, select: { id: true } })
    if (clash) return failure("A folder with that name already exists in this workspace");

    const path = await uniqueFolderPath(trimmed)
    if (!path) return failure("Use a folder name without slashes or dots");

    // Create the physical folder structure
    const folderPath = path.replace(/^\//, ''); // Remove leading slash
    const vodFolderPath = join(process.cwd(), "data/vod", folderPath);
    const jsonFolderPath = join(process.cwd(), "data/json", folderPath);

    try {
        // Create both folders concurrently
        await Promise.all([
            mkdir(vodFolderPath, { recursive: true }),
            mkdir(jsonFolderPath, { recursive: true })
        ]);
    } catch (error) {
        console.error('Failed to create folder structure:', error);
        return failure("Failed to create folder structure");
    }

    const folderData: Prisma.FolderUncheckedCreateInput = {
        name: trimmed,
        path,
        isPublic,
        workspaceId,
    };

    if (ownerId) folderData.ownerId = ownerId;
    if (allowedUsers && allowedUsers.length > 0) {
        folderData.allowedUsers = JSON.stringify(allowedUsers);
    }

    const folder = await db.folder.create({
        data: folderData,
        select: {
            id: true,
            name: true,
            path: true,
            isPublic: true,
            ownerId: true,
            allowedUsers: true,
            createdAt: true
        }
    })

    revalidatePath('/folders');
    return { message: 'Folder created', folder: toFolderRecord(folder) };
}
export async function deleteFolder(id: number) {
    try {
        const actor = await getActor()
        const folder = await db.folder.findUnique({ where: { id } })
        if (!folder || !(await canManageItem(actor, folder, "FOLDER_DELETE"))) {
            return failure("Permission denied")
        }

        const released = await deleteFolderAndReleaseVideos(id)
        if ("error" in released) return failure(released.error)

        revalidatePath('/folders');
        revalidatePath('/explore');
        revalidatePath('/admin');
        for (const videoId of released.videoIds) revalidatePath(`/${videoId}`)
        return {
            message: released.videoIds.length > 0
                ? 'Folder deleted. Videos in it are now outside the folder.'
                : 'Folder deleted successfully',
        };
    } catch (error) {
        console.error("Failed to delete folder:", error);
        return failure("Failed to delete folder");
    }
}

export async function fetchFoldersWithStats() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !roleHasPermission(actor.role, "FOLDER_READ")) {
        return { workspace: null, canCreate: false, folders: [] }
    }

    const folders = await db.folder.findMany({
        where: { workspaceId: context.current.id },
        orderBy: {
            createdAt: 'desc'
        },
        include: {
            _count: {
                select: { Video: true }
            },
        }
    });

    return {
        workspace: { id: context.current.id, name: context.current.name, role: context.current.role },
        canCreate: canCreateInWorkspace(actor, context.current.role, "FOLDER_CREATE"),
        folders: folders.map(folder => ({
            ...toFolderRecord(folder),
            videoCount: folder._count.Video,
            canDelete: canManageWorkspaceItem(actor, folder, context.current.role, "FOLDER_DELETE"),
        })),
    };
}

export async function updateFolderPermissions(folderId: number, isPublic: boolean, allowedUsers?: string[]) {
    const actor = await getActor()

    if (!actor.id) {
        return failure("Authentication required");
    }

    const folder = await db.folder.findUnique({
        where: { id: folderId }
    });

    if (!folder || !(await canManageItem(actor, folder, "FOLDER_UPDATE"))) {
        return failure("Permission denied");
    }

    const updateData: Prisma.FolderUncheckedUpdateInput = { isPublic };
    if (allowedUsers && allowedUsers.length > 0) {
        updateData.allowedUsers = JSON.stringify(allowedUsers);
    } else {
        updateData.allowedUsers = null;
    }

    const updatedFolder = await db.folder.update({
        where: { id: folderId },
        data: updateData
    });

    revalidatePath('/folders');
    return { message: 'Folder permissions updated', folder: toFolderRecord(updatedFolder) };
}
