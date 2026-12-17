"use server"

import { db } from "@/lib/db-client";
import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { mkdir, rm, writeFile } from "fs/promises";
import { revalidatePath } from "next/cache";
import path, { join } from "path";
import { initializeMinio } from "./minio";
import { Worker } from 'worker_threads';
import { tmpdir } from "os";
import { canManageOwned, getActor, requirePermission } from "@/lib/access";
import { roleHasPermission } from "@/lib/permission-map";
import { zodError } from "@/lib/schemas/result";
import { ownerVideoSchema, uploadDetailsSchema, uploadFileSchema } from "@/lib/schemas/video";

export async function fetchVideos() {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    return await db.video.findMany({
        orderBy: {
            createdAt: 'desc'
        },
        include: {
            folder: true,
            owner: true
        }
    })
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

export async function fetchUserVideos(userId: string) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    return await db.video.findMany({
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

    const videos = await db.video.findMany({
        where: {
            id: { in: unique },
            ...(actor.id
                ? {
                    OR: [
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

    if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") return video
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return null

    const viewerId = actor.id ?? userId

    // Check if user has access to this video
    if (video.isPublic) {
        // If video is public, check folder permissions
        if (video.folder && !video.folder.isPublic) {
            if (!viewerId) return null;
            if (video.folder.ownerId !== viewerId && !isUserInAllowedList(video.folder.allowedUsers, viewerId)) {
                return null;
            }
        }
        return video;
    }

    // Video is private, check permissions
    if (!viewerId) return null;

    // Owner can always access
    if (video.ownerId === viewerId) return video;

    // Check if user is in allowed list
    if (isUserInAllowedList(video.allowedUsers, viewerId)) return video;

    // Check folder permissions
    if (video.folder) {
        if (video.folder.ownerId === viewerId) return video;
        if (isUserInAllowedList(video.folder.allowedUsers, viewerId)) return video;
    }

    return null;
}

function isUserInAllowedList(allowedUsers: string | null, userId: string): boolean {
    if (!allowedUsers) return false;
    try {
        const allowedUserIds = JSON.parse(allowedUsers);
        return Array.isArray(allowedUserIds) && allowedUserIds.includes(userId);
    } catch {
        return false;
    }
}

export async function updateVideoDetails(videoId: number, title: string, description?: string) {
    const parsed = ownerVideoSchema.safeParse({ title, description })
    if (!parsed.success) return Error(zodError(parsed.error))
    const trimmedTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !canManageOwned(actor, video.ownerId, "VIDEO_UPDATE")) {
        return Error('Permission denied')
    }

    const updated = await db.video.update({
        where: { id: videoId },
        data: {
            title: trimmedTitle,
            description: nextDescription,
        },
    })

    revalidatePath('/')
    revalidatePath(`/${videoId}`)
    return { message: 'Video updated', video: updated }
}

export async function deleteVideo(videoId: number) {
    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !canManageOwned(actor, video.ownerId, "VIDEO_DELETE")) {
        return Error('Permission denied')
    }

    await db.videoVersion.deleteMany({ where: { videoId } })
    await db.video.delete({ where: { id: videoId } })

    const stored = video.path.match(/^\/video\/(.+)\.json\/master\.m3u8$/)
    if (stored?.[1]) {
        await rm(join(process.cwd(), "data", "vod", stored[1]), { recursive: true, force: true }).catch(() => undefined)
        await rm(join(process.cwd(), "data", "json", `${stored[1]}.json`), { force: true }).catch(() => undefined)
    }

    revalidatePath('/')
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

    if (!video || !canManageOwned(actor, video.ownerId, "VIDEO_UPDATE")) {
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

    revalidatePath('/');
    return { message: 'Video permissions updated', video: updatedVideo };
}

export async function uploadVideo(title: string, file: File, description?: string, folderID?: string, isPublic: boolean = true, allowedUsers?: string[]) {
    const details = uploadDetailsSchema.safeParse({ title, description, folder: folderID })
    if (!details.success) return Error(zodError(details.error))
    const uploaded = uploadFileSchema.safeParse(file)
    if (!uploaded.success) return Error(zodError(uploaded.error))
    title = details.data.title
    description = details.data.description

    const { actor, allowed } = await requirePermission("VIDEO_CREATE")
    if (!allowed) return Error('You do not have permission to upload videos')
    const ownerId = actor.id;

    await initializeMinio();

    const ext = path.extname(file.name);
    const fileName = randomUUID();

    // Get folder information if folderID is provided
    const folder = folderID
        ? await db.folder.findUnique({ where: { id: +folderID } })
        : null;

    // Get folder path
    const folderPath = folder ? folder.path.replace(/^\//, '') : ''; // Remove leading slash
    const vodFolderPath = join(tmpdir(), 'video-upload')
    const jsonFolderPath = join(process.cwd(), "data/json", folderPath);

    await mkdir(vodFolderPath, { recursive: true });


    // Create file paths with folder structure
    const videopath = join(vodFolderPath, fileName + ext);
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

    // Write files and wait for completion
    await Promise.all([
        writeFile(jsonpath, jsonbuffer),
        writeFile(videopath, buffer)
    ]);

    // Add a small delay to ensure files are fully written
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Create video entry first without thumbnail
    const video = await db.video.create({
        data: {
            title,
            filename: file.name,
            path: `/video/${folderPath ? folderPath + '/' : ''}${fileName}.json/master.m3u8`,
            thumbnail: null,
            ...struct
        }
    });

    // Start both workers with folder information
    generateResolutionsInWorker(fileName, videopath, video.id, folderPath);
    generateThumbnailInWorker(fileName, videopath, video.id, folderPath);

    // Revalidate after ensuring files are written
    revalidatePath('/');

    return {
        message: 'Video uploaded',
        video
    }
}

async function generateThumbnailInWorker(fileName: string, videopath: string, videoId: number, folderPath: string) {
    try {
        const worker = new Worker(join(process.cwd(), 'src', 'workers', 'thumbnail-worker.ts'), {
            workerData: {
                env: process.env
            },
            execArgv: ['--require', 'ts-node/register']
        });

        worker.postMessage({ fileName, videopath, videoId, folderPath });

        worker.on('error', (error) => {
            console.error('Thumbnail worker error:', error);
        });

        worker.on('exit', (code) => {
            if (code !== 0) {
                console.error(`Thumbnail worker stopped with exit code ${code}`);
            }
        });
    } catch (error) {
        console.error('Failed to start thumbnail worker:', error);
    }
}

async function generateResolutionsInWorker(fileName: string, videopath: string, videoId: number, folderPath: string) {
    try {
        const worker = new Worker(join(process.cwd(), 'src', 'workers', 'resolution-worker.ts'), {
            workerData: {
                env: process.env
            },
            execArgv: ['--require', 'ts-node/register']
        });

        worker.postMessage({ fileName, videopath, videoId, folderPath });

        worker.on('error', (error) => {
            console.error('Resolution worker error:', error);
        });

        worker.on('exit', (code) => {
            if (code !== 0) {
                console.error(`Resolution worker stopped with exit code ${code}`);
            }
        });
    } catch (error) {
        console.error('Failed to start resolution worker:', error);
    }
}
