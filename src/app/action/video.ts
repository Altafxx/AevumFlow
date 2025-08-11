"use server"

import { db } from "@/lib/db-client";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { revalidatePath } from "next/cache";
import path, { join } from "path";
import { initializeMinio } from "./minio";
import { Worker } from 'worker_threads';
import { tmpdir } from "os";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

export async function fetchVideos() {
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
    return await db.video.findMany({
        where: {
            isPublic: true,
            folder: {
                OR: [
                    { isPublic: true },
                    { isPublic: null } // Handle null case for backwards compatibility
                ]
            }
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
    const video = await db.video.findUnique({
        where: { id },
        include: {
            folder: true,
            versions: true,
            owner: true
        }
    });

    if (!video) return null;

    // Check if user has access to this video
    if (video.isPublic) {
        // If video is public, check folder permissions
        if (video.folder && !video.folder.isPublic) {
            if (!userId) return null;
            if (video.folder.ownerId !== userId && !isUserInAllowedList(video.folder.allowedUsers, userId)) {
                return null;
            }
        }
        return video;
    }

    // Video is private, check permissions
    if (!userId) return null;

    // Owner can always access
    if (video.ownerId === userId) return video;

    // Check if user is in allowed list
    if (isUserInAllowedList(video.allowedUsers, userId)) return video;

    // Check folder permissions
    if (video.folder) {
        if (video.folder.ownerId === userId) return video;
        if (isUserInAllowedList(video.folder.allowedUsers, userId)) return video;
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

export async function updateVideoPermissions(videoId: number, isPublic: boolean, allowedUsers?: string[]) {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) {
        return Error('Authentication required');
    }

    // Check if user owns the video
    const video = await db.video.findUnique({
        where: { id: videoId }
    });

    if (!video || video.ownerId !== userId) {
        return Error('Permission denied');
    }

    const updateData: any = { isPublic };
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
    if (!file) return Error('No file provided');
    if (!title) return Error('No title provided');

    // Get current user session
    const session = await getServerSession(authOptions);
    const ownerId = session?.user?.id;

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
