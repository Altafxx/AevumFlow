"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Translate } from "@/lib/i18n/translator"

import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:video");
import { randomUUID } from "crypto";
import { createWriteStream } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as NodeReadableStream } from "stream/web";
import { revalidatePath } from "next/cache";
import path, { join } from "path";
import { initializeMinio } from "@/lib/thumbnail-storage";
import { getActor } from "@/lib/access";
import { purgeExpiredTrashedVideos, purgeVideoPermanently } from "@/lib/trash";
import { videoStorageMap } from "@/lib/storage-usage";
import { workspaceRoleHas } from "@/lib/workspace-roles";
import {
    canCreateInWorkspace,
    canManageItem,
    folderListWhere,
    getWorkspaceContext,
    isFolderMember,
    watchViewerFor,
    workspaceRoleFor,
} from "@/lib/workspace";
import { enqueueVideoJobs } from "@/lib/video-queue";
import { Permission, roleHasPermission } from "@/lib/permission-map";
import { zodError } from "@/lib/schemas/result";
import { createUploadFileSchema, ownerVideoSchema, uploadDetailsSchema } from "@/lib/schemas/video";
import { getSiteSettings } from "@/lib/site-settings";
import { isPrismaError } from "@/lib/prisma-errors";
import { collectVideoTags, normalizeTag } from "@/lib/video-tags";
import { syncVideoTags } from "@/lib/video-tags-db";
import { allowedUserIdsFor, DEFAULT_VIDEO_VISIBILITY, visibilityError, visibleVideoWhere, VideoVisibility } from "@/lib/video-visibility";

function failure(error: string) {
    return { error }
}

function revalidateVideoLists() {
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.trash)
}

/** Returns an error (worded by `t`) naming any ID that is not an account, or null when all exist. */
async function allowedUsersError(userIds: readonly string[], t: Translate) {
    if (userIds.length === 0) return null
    const found = await db.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true } })
    const known = new Set(found.map((user) => user.id))
    const missing = userIds.filter((id) => !known.has(id))
    return missing.length > 0 ? t("server.video.noAccountIds", { ids: missing.join(", ") }) : null
}

/** Public videos from every workspace, optionally filtered by a `#tag` name. */
export async function fetchExploreVideos(tag?: string) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, Permission.VIDEO_READ)) return []

    const normalizedTag = tag ? normalizeTag(tag) : null
    if (tag && !normalizedTag) return []

    return await db.video.findMany({
        where: {
            visibility: VideoVisibility.PUBLIC,
            trashedAt: null,
            ...(normalizedTag ? { tags: { some: { tag: { name: normalizedTag } } } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
            workspace: { select: { id: true, name: true } },
            owner: { select: { id: true, name: true } },
            tags: { include: { tag: { select: { name: true } } }, orderBy: { tag: { name: 'asc' } } },
        },
    })
}

/**
 * Videos in the current workspace that the viewer can watch, grouped by the folders they can open.
 * The workspace Owner also gets the folders they are not in, as locked entries with no videos.
 */
export async function fetchWorkspaceHome() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null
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
            orderBy: { updatedAt: 'desc' },
            select: { id: true, publicId: true, name: true, updatedAt: true, members: { where: { userId: actorId }, select: { userId: true } } },
        }),
    ])

    const openFolderIds = new Set(folders.filter((folder) => folder.members.length > 0).map((folder) => folder.id))
    const mappedFolders = folders.map((folder) => {
        const folderVideos = openFolderIds.has(folder.id) ? videos.filter((video) => video.folderID === folder.id) : []
        const latestActivity = folderVideos[0]?.createdAt.getTime() ?? folder.updatedAt.getTime()
        return {
            id: folder.id,
            publicId: folder.publicId,
            name: folder.name,
            locked: !openFolderIds.has(folder.id),
            videos: folderVideos,
            latestActivity,
        }
    })
    mappedFolders.sort((left, right) => right.latestActivity - left.latestActivity)

    return {
        workspace: { id: workspaceId, name: context.current.name, role: context.current.role },
        canUpload: canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE),
        // A video in a folder the viewer cannot open still shows, without its folder.
        videos: videos.filter((video) => video.folderID == null || !openFolderIds.has(video.folderID)),
        folders: mappedFolders.map(({ latestActivity: _latestActivity, ...folder }) => folder),
    }
}

/**
 * A single folder and the videos inside it that the signed-in member can watch.
 * Only members of the folder can open it (even the workspace owner cannot open a locked folder).
 */
export async function fetchFolderPage(publicId: string) {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null

    const folder = await db.folder.findUnique({
        where: { publicId },
        select: {
            id: true,
            publicId: true,
            name: true,
            workspaceId: true,
            members: { where: { userId: actor.id }, select: { userId: true } },
        },
    })
    if (!folder || folder.members.length === 0) return null

    const [viewer, role] = await Promise.all([
        watchViewerFor(actor),
        workspaceRoleFor(actor.id, folder.workspaceId),
    ])
    const videos = await db.video.findMany({
        where: { AND: [{ folderID: folder.id }, visibleVideoWhere(viewer)] },
        orderBy: { createdAt: 'desc' },
    })

    return {
        folder: { id: folder.id, publicId: folder.publicId, name: folder.name },
        canUpload: canCreateInWorkspace(actor, role, Permission.VIDEO_CREATE),
        videos,
    }
}

/** Polls processing state and thumbnail paths for up to 50 visible video IDs so the home view can refresh pending uploads. */
export async function fetchHomeVideoStatuses(ids: number[]) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, Permission.VIDEO_READ)) return []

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

/** Updates a video's title, description, and `#tags` for users who can manage the item in its workspace, then revalidates video lists and the watch page. */
export async function updateVideoDetails(videoId: number, title: string, description?: string, tags?: string) {
    const { t, locale } = await getServerTranslations()
    const parsed = ownerVideoSchema.safeParse({ title, description, tags })
    if (!parsed.success) return failure(zodError(parsed.error, locale))
    const trimmedTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, Permission.VIDEO_UPDATE))) {
        return failure(t("server.common.permissionDenied"))
    }

    let updated
    try {
        updated = await db.video.update({
            where: { id: videoId },
            data: {
                title: trimmedTitle,
                description: nextDescription,
            },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        throw error
    }

    if (tags !== undefined) {
        await syncVideoTags(videoId, collectVideoTags(tags, nextDescription))
    }

    log.info("Video updated", { event: "video.updated", userId: actor.id, videoId, workspaceId: video.workspaceId })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.updated"), video: updated }
}

/** Moves a finished video to Trash (`trashedAt` set) for users who can manage it, rejecting videos that are still processing and revalidating video pages. */
export async function deleteVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, Permission.VIDEO_DELETE))) {
        return failure(t("server.common.permissionDenied"))
    }
    if (video.isProcessing) {
        return failure(t("server.common.waitForProcessing"))
    }
    if (video.trashedAt) {
        return { message: t("server.video.alreadyInTrash") }
    }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: new Date() },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        throw error
    }

    log.info("Video moved to trash", { event: "video.trashed", userId: actor.id, videoId, workspaceId: video.workspaceId })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.movedToTrash") }
}

/** Restores a trashed video (`trashedAt` cleared) for users who can manage it and revalidates video lists and the watch page. */
export async function restoreVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, Permission.VIDEO_DELETE))) {
        return failure(t("server.common.permissionDenied"))
    }
    if (!video.trashedAt) {
        return failure(t("server.common.videoNotInTrash"))
    }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: null },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        throw error
    }

    log.info("Video restored", { event: "video.restored", userId: actor.id, videoId, workspaceId: video.workspaceId })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.restored") }
}

/** Permanently deletes a trashed, non-processing video's database records and stored files for users who can manage it, then revalidates video pages. */
export async function permanentlyDeleteVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, Permission.VIDEO_DELETE))) {
        return failure(t("server.common.permissionDenied"))
    }
    if (!video.trashedAt) {
        return failure(t("server.common.moveToTrashFirst"))
    }
    if (video.isProcessing) {
        return failure(t("server.common.waitForProcessing"))
    }

    const removed = await purgeVideoPermanently(video)
    if (!removed) return failure(t("server.common.videoNotFound"))

    log.info("Video permanently deleted", { event: "video.deleted", userId: actor.id, videoId, workspaceId: video.workspaceId })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.permanentlyDeleted") }
}

export type TrashedVideoItem = {
    id: number
    publicId: string
    title: string
    filename: string
    folderName: string | null
    ownerName: string | null
    trashedAt: string
    storageBytes: number
}

/** Purges expired trash and lists trashed videos in the current workspace (all for Owner/Admin, own for Member, empty for Viewer) with storage sizes. */
export async function fetchTrashedVideos(): Promise<{ workspaceName: string; videos: TrashedVideoItem[] } | null> {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !actor.id) return null

    await purgeExpiredTrashedVideos()

    const canManageAll = workspaceRoleHas(context.current.role, "CONTENT_MANAGE_ANY")
    const canManageOwn = workspaceRoleHas(context.current.role, "CONTENT_CREATE")
    if (!canManageAll && !canManageOwn) {
        return { workspaceName: context.current.name, videos: [] }
    }

    const videos = await db.video.findMany({
        where: {
            workspaceId: context.current.id,
            trashedAt: { not: null },
            ...(canManageAll ? {} : { ownerId: actor.id }),
        },
        include: {
            folder: { select: { name: true } },
            owner: { select: { name: true, email: true } },
        },
        orderBy: { trashedAt: "desc" },
    })

    const storage = await videoStorageMap(videos.map((video) => ({ id: video.id, path: video.path })))

    return {
        workspaceName: context.current.name,
        videos: videos.map((video) => ({
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            filename: video.filename,
            folderName: video.folder?.name ?? null,
            ownerName: video.owner?.name || video.owner?.email || null,
            trashedAt: video.trashedAt!.toISOString(),
            storageBytes: storage.get(video.id) ?? 0,
        })),
    }
}

/** Updates a video's visibility scope and Private allowed-user list; restricted to the video's owner with `VIDEO_UPDATE` permission, then revalidates video pages. */
export async function updateVideoPermissions(videoId: number, visibility: VideoVisibility, allowedUsers?: string[]) {
    const { t } = await getServerTranslations()
    const actor = await getActor()

    if (!actor.id) {
        return failure(t("server.video.authRequired"));
    }

    const video = await db.video.findUnique({
        where: { id: videoId }
    });

    if (!video || video.ownerId !== actor.id || !roleHasPermission(actor.role, Permission.VIDEO_UPDATE)) {
        return failure(t("server.common.permissionDenied"));
    }

    const invalid = visibilityError(visibility, video.folderID, t)
    if (invalid) return failure(invalid)
    const userIds = allowedUserIdsFor(visibility, allowedUsers)
    const unknown = await allowedUsersError(userIds, t)
    if (unknown) return failure(unknown)

    let updatedVideo
    try {
        updatedVideo = await db.video.update({
            where: { id: videoId },
            data: {
                visibility,
                allowedUsers: { deleteMany: {}, create: userIds.map((userId) => ({ userId })) },
            },
            include: { allowedUsers: { select: { userId: true } } },
        });
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        if (isPrismaError(error, "P2003")) return failure(t("server.video.unknownAllowedUser"))
        throw error
    }

    log.info("Video permissions updated", { event: "video.permissions_updated", userId: actor.id, videoId, visibility })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.permissionsUpdated"), video: updatedVideo };
}

/** Validates and stores an uploaded video under `<workspace-uuid>/<video-uuid>` with an initial manifest, creates the DB record, enqueues processing jobs, and cleans up files/rows on failure. */
export async function uploadVideo(
    title: string,
    file: File,
    description?: string,
    folderID?: string,
    visibility: VideoVisibility = DEFAULT_VIDEO_VISIBILITY,
    allowedUsers?: string[],
    tags?: string,
) {
    const { t, locale } = await getServerTranslations()
    const details = uploadDetailsSchema.safeParse({ title, description, folder: folderID })
    if (!details.success) return failure(zodError(details.error, locale))
    const { maxUploadSizeMb } = await getSiteSettings()
    const uploaded = createUploadFileSchema(maxUploadSizeMb).safeParse(file)
    if (!uploaded.success) return failure(zodError(uploaded.error, locale))
    title = details.data.title
    description = details.data.description

    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE)) {
        return failure(t("server.video.noUploadPermission"))
    }
    const ownerId = actor.id;
    const workspaceId = context.current.id;

    const folder = folderID
        ? await db.folder.findFirst({ where: { id: +folderID, workspaceId } })
        : null;
    if (folderID && !folder) return failure(t("server.video.folderNotInWorkspace"))
    if (folder && !(await isFolderMember(ownerId, folder.id))) return failure(t("server.video.notFolderMember"))

    const invalid = visibilityError(visibility, folder?.id, t)
    if (invalid) return failure(invalid)
    const userIds = allowedUserIdsFor(visibility, allowedUsers)
    const unknown = await allowedUsersError(userIds, t)
    if (unknown) return failure(unknown)

    await initializeMinio();

    const ext = path.extname(file.name);
    const fileName = randomUUID();

    // Files live under <workspace-uuid>/<video-uuid>. A folder only groups videos for access,
    // so moving a video out of one never moves its files or changes its playback path.
    const storageDir = workspaceId;
    const storedFolder = join(process.cwd(), "data/vod", storageDir, fileName)
    const jsonFolderPath = join(process.cwd(), "data/json", storageDir);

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

    const jsonbuffer = Buffer.from(JSON.stringify(source));
    await writeFile(jsonpath, jsonbuffer);

    let video
    try {
        video = await db.video.create({
            data: {
                title,
                filename: file.name,
                path: `/video/${storageDir ? storageDir + '/' : ''}${fileName}.json/master.m3u8`,
                thumbnail: null,
                workspaceId,
                folderID: folder?.id,
                description: description || undefined,
                ownerId: ownerId ?? undefined,
                visibility,
                allowedUsers: { create: userIds.map((userId) => ({ userId })) },
            },
            include: { allowedUsers: { select: { userId: true } } },
        });
    } catch (error) {
        await rm(storedFolder, { recursive: true, force: true }).catch(() => undefined)
        await rm(jsonpath, { force: true }).catch(() => undefined)
        if (isPrismaError(error, "P2003")) return failure(t("server.video.unknownAllowedUser"))
        throw error
    }

    try {
        const sourceStream = Readable.fromWeb(file.stream() as unknown as NodeReadableStream)
        await pipeline(sourceStream, createWriteStream(join(storedFolder, `upload${ext}`)))
    } catch (error) {
        await db.video.delete({ where: { id: video.id } }).catch(() => undefined)
        await rm(storedFolder, { recursive: true, force: true }).catch(() => undefined)
        await rm(jsonpath, { force: true }).catch(() => undefined)
        log.error("Could not store the upload", { err: error })
        return failure(t("server.video.storeFailed"))
    }

    const tagNames = collectVideoTags(tags, description)
    if (tagNames.length > 0) {
        await syncVideoTags(video.id, tagNames)
    }

    await enqueueVideoJobs(video.id)

    log.info("Video uploaded and queued", {
        event: "video.uploaded",
        userId: actor.id,
        workspaceId: video.workspaceId,
        videoId: video.id,
        visibility: video.visibility,
        folderId: video.folderID,
    })
    revalidateVideoLists()

    return {
        message: t("server.video.uploaded"),
        video
    }
}
