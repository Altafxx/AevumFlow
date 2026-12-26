"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { AuditScope, recordAuditLog, recordVideoAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:admin")
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release"
import { purgeVideoPermanently } from "@/lib/trash"
import { zodError } from "@/lib/schemas/result"
import { adminVideoSchema } from "@/lib/schemas/video"
import { isPrismaError } from "@/lib/prisma-errors"
import { collectVideoTags } from "@/lib/video-tags"
import { syncVideoTags } from "@/lib/video-tags-db"
import { visibilityError, VideoVisibility } from "@/lib/video-visibility"
import { requireSuperAdmin } from "@/lib/admin-guards"

/** Updates a video's title, description, visibility scope, and `#tags` (super admin only), clearing Private allowed users when switching away from Private, and revalidates affected pages. */
export async function updateAdminVideo(videoId: number, title: string, description: string, visibility: VideoVisibility, tags?: string) {
    const { t, locale } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminVideos") }

    const parsed = adminVideoSchema.safeParse({ title, description, visibility, tags })
    if (!parsed.success) return { error: zodError(parsed.error, locale) }
    const nextTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const video = await db.video.findUnique({ where: { id: videoId }, select: { id: true, publicId: true, folderID: true, workspaceId: true, visibility: true } })
    if (!video) return { error: t("server.common.videoNotFound") }
    const invalid = visibilityError(parsed.data.visibility, video.folderID, t)
    if (invalid) return { error: invalid }

    try {
        await db.video.update({
            where: { id: videoId },
            data: {
                title: nextTitle,
                description: nextDescription ? nextDescription : null,
                visibility: parsed.data.visibility,
                ...(parsed.data.visibility !== VideoVisibility.PRIVATE ? { allowedUsers: { deleteMany: {} } } : {}),
            },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    if (tags !== undefined) {
        await syncVideoTags(videoId, collectVideoTags(tags, nextDescription))
    }

    await recordVideoAuditLog(AuditScope.ADMIN, "admin.video_update", actor.id, { ...video, title: nextTitle }, {
        visibility: parsed.data.visibility,
        from: video.visibility,
    })
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Renames a folder while enforcing per-workspace name uniqueness (super admin only) and revalidates admin, folder, and home pages. */
export async function updateAdminFolder(folderId: number, name: string) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminFolders") }

    const nextName = name.trim()
    if (!nextName || nextName.length > 80) {
        return { error: t("server.admin.folderNameLength") }
    }

    const folder = await db.folder.findUnique({ where: { id: folderId } })
    if (!folder) return { error: t("server.common.folderNotFound") }

    const clash = await db.folder.findFirst({
        where: { id: { not: folderId }, workspaceId: folder.workspaceId, name: nextName },
        select: { id: true },
    })
    if (clash) return { error: t("server.admin.folderNameTaken") }

    try {
        await db.folder.update({
            where: { id: folderId },
            data: { name: nextName },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.folderNotFound") }
        log.error("Could not update folder", { err: error })
        return { error: t("server.admin.folderUpdateFailed") }
    }
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.folder_rename",
        actorId: actor.id,
        workspaceId: folder.workspaceId,
        targetType: "folder",
        targetId: folderId,
        targetLabel: nextName,
        metadata: { from: folder.name },
    })

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}

/** Moves a non-processing video to Trash (`trashedAt` set, super admin only) and revalidates admin and video pages. */
export async function deleteAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (video.isProcessing) return { error: t("server.common.waitForProcessing") }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: new Date() },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    await recordVideoAuditLog(AuditScope.ADMIN, "admin.video_trash", actor.id, video)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Restores a trashed video (`trashedAt` cleared, super admin only) and revalidates admin and video pages. */
export async function restoreAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminRestoreVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (!video.trashedAt) return { error: t("server.common.videoNotInTrash") }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: null },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    await recordVideoAuditLog(AuditScope.ADMIN, "admin.video_restore", actor.id, video)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Permanently deletes a trashed, non-processing video's DB records and stored files (super admin only) and revalidates admin and video pages. */
export async function permanentlyDeleteAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (!video.trashedAt) return { error: t("server.common.moveToTrashFirst") }
    if (video.isProcessing) return { error: t("server.common.waitForProcessing") }

    const removed = await purgeVideoPermanently(video)
    if (!removed) return { error: t("server.common.videoNotFound") }

    await recordVideoAuditLog(AuditScope.ADMIN, "admin.video_purge", actor.id, video)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Deletes a folder (super admin only), releasing its videos to the workspace root and turning Folder-scope videos Private, then revalidates affected pages. */
export async function deleteAdminFolder(folderId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteFolders") }

    const folder = await db.folder.findUnique({ where: { id: folderId }, select: { name: true, workspaceId: true } })
    const released = await deleteFolderAndReleaseVideos(folderId, t)
    if ("error" in released) return released
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.folder_delete",
        actorId: actor.id,
        workspaceId: folder?.workspaceId ?? null,
        targetType: "folder",
        targetId: folderId,
        targetLabel: folder?.name ?? null,
        metadata: { releasedVideos: released.videoPublicIds.length },
    })

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(released.folderPublicId))
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    for (const publicId of released.videoPublicIds) revalidatePath(ROUTES.video(publicId))
    return { ok: true as const }
}
