"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import type { UsageStatistics, VideoQueueJob } from "@/components/admin/v1/types"
import { ProcessingJobStatus, ProcessingJobType } from "@/generated/prisma/enums"
import { readVideoQueueActivity, sourceFileForVideo } from "@/lib/video-queue"
import { uploadSourceExists } from "@/lib/encode-outputs"
import { db } from "@/lib/db-client"
import { type Role } from "@/lib/permission-map"
import { cachedVideoStorageMap } from "@/lib/storage-usage"
import { ownerLabel, requireStaff } from "@/lib/admin-guards"

/** Lists processing videos (with live worker state and stage) followed by untrashed videos with a FAILED job and its failed stage, for the staff-only `/admin/queue` tab. */
export async function fetchVideoQueue(): Promise<VideoQueueJob[]> {
    await requireStaff(ROUTES.admin)
    const activity = await readVideoQueueActivity()
    const { currentId, stage, activeByVideoId } = activity
    const select = {
        id: true,
        publicId: true,
        title: true,
        filename: true,
        path: true,
        createdAt: true,
        owner: { select: { name: true, email: true } },
    } as const
    const [videos, failedVideos] = await Promise.all([
        db.video.findMany({ where: { isProcessing: true }, orderBy: { createdAt: "asc" }, select }),
        db.video.findMany({
            where: { isProcessing: false, trashedAt: null, processingJobs: { some: { status: ProcessingJobStatus.FAILED } } },
            orderBy: { createdAt: "asc" },
            select: {
                ...select,
                processingJobs: { where: { status: ProcessingJobStatus.FAILED }, orderBy: { type: "asc" }, select: { type: true, stage: true } },
            },
        }),
    ])

    const failed = await Promise.all(failedVideos.map(async (video): Promise<VideoQueueJob> => ({
        id: video.id,
        publicId: video.publicId,
        title: video.title,
        filename: video.filename,
        ownerName: ownerLabel(video.owner),
        createdAt: video.createdAt.toISOString(),
        state: "failed",
        position: null,
        resolution: video.processingJobs
            .map((job) => job.stage ?? (job.type === ProcessingJobType.THUMBNAIL ? "Thumbnail" : "Encoding"))
            .join(", "),
        retryable: await uploadSourceExists(sourceFileForVideo(video)),
    })))

    return [...videos.map((video, index): VideoQueueJob => {
        const active = activeByVideoId ? activeByVideoId.has(video.id) : video.id === currentId
        const activeStage = activeByVideoId ? (activeByVideoId.get(video.id) ?? null) : (video.id === currentId ? stage : null)
        return {
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            filename: video.filename,
            ownerName: ownerLabel(video.owner),
            createdAt: video.createdAt.toISOString(),
            state: active ? "running" : "waiting",
            position: index + 1,
            resolution: active ? activeStage : null,
            retryable: false,
        }
    }), ...failed]
}

/** Aggregates site-wide video, folder, workspace, account, and API key storage and usage metrics for staff at `/admin/statistics`. */
export async function fetchUsageStatistics(): Promise<{ stats: UsageStatistics; actorRole: Role }> {
    const actor = await requireStaff(ROUTES.adminStatistics)
    const { t } = await getServerTranslations()

    const [videos, folders, users, workspaces, apiKeys] = await Promise.all([
        db.video.findMany({
            include: {
                folder: { select: { name: true } },
                workspace: { select: { name: true } },
                owner: { select: { name: true, email: true } },
            },
        }),
        db.folder.findMany({
            include: {
                workspace: { select: { name: true } },
                owner: { select: { name: true, email: true } },
                _count: { select: { Video: true } },
            },
        }),
        db.user.findMany({
            select: {
                id: true,
                name: true,
                email: true,
                _count: { select: { videos: true } },
            },
        }),
        db.workspace.findMany({
            include: {
                owner: { select: { name: true, email: true } },
                _count: { select: { members: true, folders: true, videos: true } },
            },
        }),
        db.apiKey.findMany({
            select: {
                id: true,
                name: true,
                prefix: true,
                useCount: true,
                lastUsedAt: true,
                expiresAt: true,
                revokedAt: true,
                user: { select: { name: true, email: true } },
                workspace: { select: { name: true } },
            },
        }),
    ])

    const storage = await cachedVideoStorageMap(videos)
    const folderStorage = new Map<number, number>()
    const userStorage = new Map<string, number>()
    const workspaceStorage = new Map<string, number>()
    const workspaceViews = new Map<string, number>()
    for (const video of videos) {
        const bytes = storage.get(video.id) ?? 0
        if (video.folderID != null) {
            folderStorage.set(video.folderID, (folderStorage.get(video.folderID) ?? 0) + bytes)
        }
        if (video.ownerId) {
            userStorage.set(video.ownerId, (userStorage.get(video.ownerId) ?? 0) + bytes)
        }
        workspaceStorage.set(video.workspaceId, (workspaceStorage.get(video.workspaceId) ?? 0) + bytes)
        workspaceViews.set(video.workspaceId, (workspaceViews.get(video.workspaceId) ?? 0) + video.viewCount)
    }

    const stats = {
        videos: videos
            .map((video) => ({
                id: video.id,
                publicId: video.publicId,
                title: video.title,
                workspaceName: video.workspace.name,
                folderName: video.folder?.name ?? null,
                ownerName: ownerLabel(video.owner),
                viewCount: video.viewCount,
                storageBytes: storage.get(video.id) ?? 0,
                trashedAt: video.trashedAt ? video.trashedAt.toISOString() : null,
                createdAt: video.createdAt.toISOString(),
            }))
            .sort((a, b) => b.viewCount - a.viewCount || b.storageBytes - a.storageBytes),
        folders: folders
            .map((folder) => ({
                id: folder.id,
                publicId: folder.publicId,
                name: folder.name,
                workspaceName: folder.workspace.name,
                ownerName: ownerLabel(folder.owner),
                videoCount: folder._count.Video,
                storageBytes: folderStorage.get(folder.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        workspaces: workspaces
            .map((workspace) => ({
                id: workspace.id,
                name: workspace.name,
                ownerName: ownerLabel(workspace.owner),
                memberCount: workspace._count.members,
                folderCount: workspace._count.folders,
                videoCount: workspace._count.videos,
                viewCount: workspaceViews.get(workspace.id) ?? 0,
                storageBytes: workspaceStorage.get(workspace.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        accounts: users
            .map((user) => ({
                id: user.id,
                name: user.name,
                email: user.email,
                videoCount: user._count.videos,
                storageBytes: userStorage.get(user.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        apiKeys: apiKeys
            .map((key) => ({
                id: key.id,
                name: key.name,
                prefix: key.prefix,
                useCount: key.useCount,
                lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
                expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
                revokedAt: key.revokedAt ? key.revokedAt.toISOString() : null,
                ownerName: key.workspace ? t("server.admin.workspaceKeyOwner", { name: key.workspace.name }) : ownerLabel(key.user),
            }))
            .sort((a, b) => b.useCount - a.useCount),
    }

    return { actorRole: actor.role, stats }
}
