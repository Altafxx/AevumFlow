"use server"

import { db } from "@/lib/db-client";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { revalidatePath } from "next/cache";
import path, { join } from "path";
import { initializeMinio } from "@/lib/thumbnail-storage";
import { getActor } from "@/lib/access";
import { removeStoredVideo } from "@/lib/folder-release";
import {
    canCreateInWorkspace,
    canManageItem,
    folderListWhere,
    getWorkspaceContext,
    isFolderMember,
    watchViewerFor,
} from "@/lib/workspace";
import { resumeVideoQueue } from "@/lib/video-queue";
import { roleHasPermission } from "@/lib/permission-map";
import { zodError } from "@/lib/schemas/result";
import { ownerVideoSchema, uploadDetailsSchema, uploadFileSchema } from "@/lib/schemas/video";
import { canWatchVideo } from "@/lib/watch-access";
import {
    allowedUsersFor,
    DEFAULT_VIDEO_VISIBILITY,
    visibilityError,
    visibleVideoWhere,
    type VideoVisibility,
} from "@/lib/video-visibility";

function revalidateVideoLists() {
    revalidatePath('/explore')
    revalidatePath('/home')
}

/** Public videos from every workspace. */
export async function fetchExploreVideos() {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    return await db.video.findMany({
        where: { visibility: "PUBLIC" },
        orderBy: { createdAt: 'desc' },
        include: {
            workspace: { select: { id: true, name: true } },
            owner: { select: { id: true, name: true } },
        },
    })
}

/**
 * Videos in the current workspace that the viewer can watch, grouped by the folders they can open.
 * The workspace Owner also gets the folders they are not in, as locked entries with no videos.
 */
export async function fetchWorkspaceHome() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, "VIDEO_READ")) return null
    const context = await getWorkspaceContext(actor)
    if (!context) return null
    const actorId = actor.id
    const workspaceId = context.current.id

    const viewer = await watchViewerFor(actor)
    const [videos, folders] = await Promise.all([
        db.video.findMany({
            where: { AND: [{ workspaceId }, visibleVideoWhere(viewer)] },
            orderBy: { createdAt: 'desc' },
        }),
        db.folder.findMany({
            where: folderListWhere(workspaceId, actorId, context.current.role),
            orderBy: { name: 'asc' },
            select: { id: true, name: true, members: { where: { userId: actorId }, select: { userId: true } } },
        }),
    ])

    const openFolderIds = new Set(folders.filter((folder) => folder.members.length > 0).map((folder) => folder.id))
    return {
        workspace: { id: workspaceId, name: context.current.name, role: context.current.role },
        canUpload: canCreateInWorkspace(actor, context.current.role, "VIDEO_CREATE"),
        // A video in a folder the viewer cannot open still shows, without its folder.
        videos: videos.filter((video) => video.folderID == null || !openFolderIds.has(video.folderID)),
        folders: folders.map((folder) => ({
            id: folder.id,
            name: folder.name,
            locked: !openFolderIds.has(folder.id),
            videos: openFolderIds.has(folder.id) ? videos.filter((video) => video.folderID === folder.id) : [],
        })),
    }
}

export async function fetchHomeVideoStatuses(ids: number[]) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, "VIDEO_READ")) return []

    const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50)
    if (unique.length === 0) return []

    const viewer = await watchViewerFor(actor)
    const videos = await db.video.findMany({
        where: { AND: [{ id: { in: unique } }, visibleVideoWhere(viewer)] },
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
            owner: { select: { id: true, name: true } },
        }
    });

    if (!video) return null;

    const viewer = await watchViewerFor({ ...actor, id: actor.id ?? userId ?? null })
    if (!canWatchVideo(viewer, video)) return null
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

    revalidateVideoLists()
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

    revalidateVideoLists()
    revalidatePath(`/${videoId}`)
    return { message: 'Video deleted' }
}

export async function updateVideoPermissions(videoId: number, visibility: VideoVisibility, allowedUsers?: string[]) {
    const actor = await getActor()

    if (!actor.id) {
        return Error('Authentication required');
    }

    const video = await db.video.findUnique({
        where: { id: videoId }
    });

    if (!video || !(await canManageItem(actor, video, "VIDEO_UPDATE"))) {
        return Error('Permission denied');
    }

    const invalid = visibilityError(visibility, video.folderID)
    if (invalid) return Error(invalid)

    const updatedVideo = await db.video.update({
        where: { id: videoId },
        data: { visibility, allowedUsers: allowedUsersFor(visibility, allowedUsers) },
    });

    revalidateVideoLists()
    revalidatePath(`/${videoId}`)
    return { message: 'Video permissions updated', video: updatedVideo };
}

export async function uploadVideo(
    title: string,
    file: File,
    description?: string,
    folderID?: string,
    visibility: VideoVisibility = DEFAULT_VIDEO_VISIBILITY,
    allowedUsers?: string[],
) {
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

    const folder = folderID
        ? await db.folder.findFirst({ where: { id: +folderID, workspaceId } })
        : null;
    if (folderID && !folder) return Error('That folder is not in this workspace')
    if (folder && !(await isFolderMember(ownerId, folder.id))) return Error('You are not a member of that folder')

    const invalid = visibilityError(visibility, folder?.id)
    if (invalid) return Error(invalid)

    await initializeMinio();

    const ext = path.extname(file.name);
    const fileName = randomUUID();

    // Store under <workspace-uuid>/<folder-uuid>/<video-uuid> or <workspace-uuid>/<video-uuid>
    const folderPath = folder ? folder.path.replace(/^\//, '') : workspaceId;
    const storedFolder = join(process.cwd(), "data/vod", folderPath, fileName)
    const jsonFolderPath = join(process.cwd(), "data/json", folderPath);

    await mkdir(storedFolder, { recursive: true });
    await mkdir(jsonFolderPath, { recursive: true });

    const jsonpath = join(jsonFolderPath, fileName + ".json");

    // Initial empty manifest
    const source = {
        "sequences": [
            {
                "clips": []
            }
        ]
    };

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
            folderID: folder?.id,
            description: description || undefined,
            ownerId: ownerId ?? undefined,
            visibility,
            allowedUsers: allowedUsersFor(visibility, allowedUsers),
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

    revalidateVideoLists()

    return {
        message: 'Video uploaded',
        video
    }
}
