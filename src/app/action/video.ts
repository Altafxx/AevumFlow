"use server"

import { db } from "@/lib/db-client";
import { Prisma } from "@/generated/prisma/client";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { revalidatePath } from "next/cache";
import path, { join } from "path";
import { initializeMinio } from "./minio";
import { getActor } from "@/lib/access";
import { removeStoredVideo } from "@/lib/folder-release";
import { canCreateInWorkspace, canManageItem, getWorkspaceContext, memberWorkspaceIds } from "@/lib/workspace";
import { resumeVideoQueue } from "@/lib/video-queue";
import { roleHasPermission } from "@/lib/permission-map";
import { zodError } from "@/lib/schemas/result";
import { ownerVideoSchema, uploadDetailsSchema, uploadFileSchema } from "@/lib/schemas/video";
import { canWatchVideo } from "@/lib/watch-access";

export async function fetchVideos() {
    const actor = await getActor()
    if (!actor.id) return fetchPublicVideos()
    return fetchUserVideos()
}

export async function fetchPublicVideos() {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    return await db.video.findMany({
        where: {
            isPublic: true,
            OR: [
                { folderID: null },
                { folder: { isPublic: true } },
            ],
        },
        orderBy: {
            createdAt: 'desc'
        },
        include: {
            folder: true,
            owner: true
        }
    })
}

export async function fetchUserVideos() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, "VIDEO_READ")) return []
    const userId = actor.id
    const context = await getWorkspaceContext(actor)

    return await db.video.findMany({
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
        include: {
            folder: true,
            owner: true
        }
    })
}

export async function fetchHomeVideoStatuses(ids: number[]) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50)
    if (unique.length === 0) return []

    const workspaceIds = await memberWorkspaceIds(actor.id)
    const videos = await db.video.findMany({
        where: {
            id: { in: unique },
            ...(actor.id
                ? {
                    OR: [
                        { workspaceId: { in: workspaceIds } },
                        { ownerId: actor.id },
                        { isPublic: true },
                        { allowedUsers: { contains: actor.id } },
                    ],
                }
                : {
                    isPublic: true,
                    OR: [{ folderID: null }, { folder: { isPublic: true } }],
                }),
        },
        select: { id: true, isProcessing: true, thumbnail: true },
    })

    return videos.map((video) => ({
        id: video.id,
        isProcessing: video.isProcessing,
        thumbnail: video.thumbnail,
    }))
}

export async function fetchVideoByID(id: number) {
    return await db.video.findUnique({
        where: { id },
        include: {
            folder: true,
            versions: true,
            owner: true
        }
    })
}

export async function fetchVideoByIDWithAuth(id: number, userId?: string) {
    const actor = await getActor()
    const video = await db.video.findUnique({
        where: { id },
        include: {
            folder: true,
            versions: true,
            owner: true
        }
    });

    if (!video) return null;

    const viewerId = actor.id ?? userId ?? null
    const workspaceIds = await memberWorkspaceIds(actor.id)
    if (!canWatchVideo({ id: viewerId, role: actor.role, workspaceIds }, video)) return null
    return video
}

export async function updateVideoDetails(videoId: number, title: string, description?: string) {
    const parsed = ownerVideoSchema.safeParse({ title, description })
    if (!parsed.success) return Error(zodError(parsed.error))
    const trimmedTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, "VIDEO_UPDATE"))) {
        return Error('Permission denied')
    }

    const updated = await db.video.update({
        where: { id: videoId },
        data: {
            title: trimmedTitle,
            description: nextDescription,
        },
    })

    revalidatePath('/explore')
    revalidatePath(`/${videoId}`)
    return { message: 'Video updated', video: updated }
}

export async function deleteVideo(videoId: number) {
    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, "VIDEO_DELETE"))) {
        return Error('Permission denied')
    }

    await db.videoVersion.deleteMany({ where: { videoId } })
    await db.video.delete({ where: { id: videoId } })
    await removeStoredVideo(video.path)

    revalidatePath('/explore')
    revalidatePath(`/${videoId}`)
    return { message: 'Video deleted' }
}

export async function updateVideoPermissions(videoId: number, isPublic: boolean, allowedUsers?: string[]) {
    const actor = await getActor()

    if (!actor.id) {
        return Error('Authentication required');
    }

    // Check if user owns the video, or is an admin with update permission
    const video = await db.video.findUnique({
        where: { id: videoId }
    });

    if (!video || !(await canManageItem(actor, video, "VIDEO_UPDATE"))) {
        return Error('Permission denied');
    }

    const updateData: Prisma.VideoUncheckedUpdateInput = { isPublic };
    if (allowedUsers && allowedUsers.length > 0) {
        updateData.allowedUsers = JSON.stringify(allowedUsers);
    } else {
        updateData.allowedUsers = null;
    }

    const updatedVideo = await db.video.update({
        where: { id: videoId },
        data: updateData
    });

    revalidatePath('/explore');
    return { message: 'Video permissions updated', video: updatedVideo };
}

export async function uploadVideo(title: string, file: File, description?: string, folderID?: string, isPublic: boolean = true, allowedUsers?: string[]) {
    const details = uploadDetailsSchema.safeParse({ title, description, folder: folderID })
    if (!details.success) return Error(zodError(details.error))
    const uploaded = uploadFileSchema.safeParse(file)
    if (!uploaded.success) return Error(zodError(uploaded.error))
    title = details.data.title
    description = details.data.description

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !canCreateInWorkspace(actor, context.current.role, "VIDEO_CREATE")) {
        return Error('You do not have permission to upload videos in this workspace')
    }
    const ownerId = actor.id;
    const workspaceId = context.current.id;

    await initializeMinio();

    const ext = path.extname(file.name);
    const fileName = randomUUID();

    // Get folder information if folderID is provided
    const folder = folderID
        ? await db.folder.findFirst({ where: { id: +folderID, workspaceId } })
        : null;
    if (folderID && !folder) return Error('That folder is not in this workspace')

    // Store under <workspace-uuid>/<folder-uuid>/<video-uuid> or <workspace-uuid>/<video-uuid>
    const folderPath = folder ? folder.path.replace(/^\//, '') : workspaceId;
    const storedFolder = join(process.cwd(), "data/vod", folderPath, fileName)
    const jsonFolderPath = join(process.cwd(), "data/json", folderPath);

    await mkdir(storedFolder, { recursive: true });
    await mkdir(jsonFolderPath, { recursive: true });

    const jsonpath = join(jsonFolderPath, fileName + ".json");


    const struct: { folderID?: number; description?: string; ownerId?: string; isPublic?: boolean; allowedUsers?: string } = {};

    // Initial empty manifest
    const source = {
        "sequences": [
            {
                "clips": []
            }
        ]
    };

    if (folder && folderID) struct['folderID'] = +folderID;
    if (description) struct['description'] = description;
    if (ownerId) struct['ownerId'] = ownerId;
    struct['isPublic'] = isPublic;
    if (allowedUsers && allowedUsers.length > 0) {
        struct['allowedUsers'] = JSON.stringify(allowedUsers);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const jsonbuffer = Buffer.from(JSON.stringify(source));
    await writeFile(jsonpath, jsonbuffer);

    const video = await db.video.create({
        data: {
            title,
            filename: file.name,
            path: `/video/${folderPath ? folderPath + '/' : ''}${fileName}.json/master.m3u8`,
            thumbnail: null,
            workspaceId,
            ...struct
        }
    });

    try {
        await writeFile(join(storedFolder, `upload${ext}`), buffer)
    } catch (error) {
        await db.video.delete({ where: { id: video.id } }).catch(() => undefined)
        console.error("Could not store the upload", error)
        return Error("Could not store the upload")
    }

    resumeVideoQueue()

    // Revalidate after ensuring files are written
    revalidatePath('/explore');

    return {
        message: 'Video uploaded',
        video
    }
}
