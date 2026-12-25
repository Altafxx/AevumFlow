import { recordVideoAuditLog, AuditScope } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { removeStoredVideo } from "@/lib/folder-release"
import { isPrismaError } from "@/lib/prisma-errors"
import { removeThumbnail } from "@/lib/thumbnail-storage"
import { TRASH_RETENTION_MS } from "@/lib/trash-retention"

export {
    daysUntilPurge,
    isTrashExpired,
    TRASH_RETENTION_DAYS,
    TRASH_RETENTION_MS,
    trashExpiresAt,
} from "@/lib/trash-retention"

/**
 * Permanently deletes a video's DB records (versions, then the video) and its stored files. Returns false if the video
 * was already deleted concurrently, in which case files are left alone.
 */
export async function purgeVideoPermanently(video: { id: number; path: string; thumbnail: string | null }) {
    try {
        await db.$transaction([
            db.videoVersion.deleteMany({ where: { videoId: video.id } }),
            db.video.delete({ where: { id: video.id } }),
        ])
    } catch (error) {
        if (isPrismaError(error, "P2025")) return false
        throw error
    }
    await removeStoredVideo(video.path)
    await removeThumbnail(video.thumbnail)
    return true
}

/** Permanently deletes videos that have been in the trash for 30 days or more. */
export async function purgeExpiredTrashedVideos(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - TRASH_RETENTION_MS)
    const expired = await db.video.findMany({
        where: {
            trashedAt: { lte: cutoff },
            isProcessing: false,
        },
        select: { id: true, title: true, workspaceId: true, path: true, thumbnail: true },
    })
    let purged = 0
    for (const video of expired) {
        if (!(await purgeVideoPermanently(video))) continue
        purged += 1
        await recordVideoAuditLog(AuditScope.WORKSPACE, "video.purge_expired", null, video)
    }
    return purged
}
