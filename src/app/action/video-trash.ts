"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { AuditScope, recordVideoAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:video");
import { revalidatePath } from "next/cache";
import { getActor } from "@/lib/access";
import { purgeExpiredTrashedVideos, purgeVideoPermanently } from "@/lib/trash";
import { cachedVideoStorageMap } from "@/lib/storage-usage";
import { workspaceRoleHas } from "@/lib/workspace-roles";
import { canManageItem, getWorkspaceContext } from "@/lib/workspace";
import { Permission } from "@/lib/permission-map";
import { isPrismaError } from "@/lib/prisma-errors";
import { failure, revalidateVideoLists } from "@/lib/video-action-helpers";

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

    await recordVideoAuditLog(AuditScope.WORKSPACE, "video.trash", actor.id, video)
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

    await recordVideoAuditLog(AuditScope.WORKSPACE, "video.restore", actor.id, video)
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

    await recordVideoAuditLog(AuditScope.WORKSPACE, "video.purge", actor.id, video)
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

    const storage = await cachedVideoStorageMap(videos)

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
