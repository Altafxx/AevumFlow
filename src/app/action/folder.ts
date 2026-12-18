"use server"
import { db } from "@/lib/db-client";
import { Prisma } from "@/generated/prisma/client";
import { revalidatePath } from "next/cache";
import { mkdir } from "fs/promises";
import { join } from "path";
import { canManageOwned, getActor, requirePermission } from "@/lib/access";
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release";
import { isStaffRole, roleHasPermission } from "@/lib/permission-map";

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

    const folders = await db.folder.findMany({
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

export async function fetchUserFolders(userId: string) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "FOLDER_READ")) return []

    const folders = await db.folder.findMany({
        where: {
            OR: [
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

    const path = "/" + trimmed.replaceAll(" ", "-").toLowerCase();

    const { actor, allowed } = await requirePermission("FOLDER_CREATE")
    if (!allowed) return failure("You do not have permission to create folders")
    const ownerId = actor.id;

    const checkFolder = await db.folder.findMany({
        where: {
            OR: [
                { name: trimmed },
                { path }
            ]
        }
    })

    if (checkFolder.length > 0) {
        return failure("Folder already exists");
    }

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
        isPublic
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
        if (!folder || !canManageOwned(actor, folder.ownerId, "FOLDER_DELETE")) {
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
    if (!roleHasPermission(actor.role, "FOLDER_READ")) return []

    const folders = await db.folder.findMany({
        where: isStaffRole(actor.role) ? undefined : {
            OR: [
                { isPublic: true },
                ...(actor.id ? [
                    { ownerId: actor.id },
                    { allowedUsers: { contains: actor.id } },
                ] : []),
            ],
        },
        orderBy: {
            createdAt: 'desc'
        },
        include: {
            _count: {
                select: { Video: true }
            },
        }
    });

    return folders.map(folder => ({
        ...toFolderRecord(folder),
        videoCount: folder._count.Video
    }));
}

export async function updateFolderPermissions(folderId: number, isPublic: boolean, allowedUsers?: string[]) {
    const actor = await getActor()

    if (!actor.id) {
        return failure("Authentication required");
    }

    const folder = await db.folder.findUnique({
        where: { id: folderId }
    });

    if (!folder || !canManageOwned(actor, folder.ownerId, "FOLDER_UPDATE")) {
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
