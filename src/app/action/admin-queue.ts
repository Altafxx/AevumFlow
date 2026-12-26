"use server"
import { revalidatePath } from "next/cache"
import { ProcessingJobStatus, ProcessingJobType } from "@/generated/prisma/enums"
import { getActor } from "@/lib/access"
import { AuditScope, recordVideoAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { uploadSourceExists } from "@/lib/encode-outputs"
import { getServerTranslations } from "@/lib/i18n/server"
import { isStaffRole } from "@/lib/permission-map"
import { ROUTES } from "@/lib/routes"
import { enqueueVideoJobs, sourceFileForVideo } from "@/lib/video-queue"

/** Lets staff (super admin and admins) re-run a video's failed processing: marks it processing again and re-enqueues its thumbnail and encode jobs on the active queue backend. */
export async function retryVideoProcessing(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }

    const video = await db.video.findUnique({
        where: { id: videoId },
        select: { id: true, title: true, workspaceId: true, path: true, filename: true, trashedAt: true, processingJobs: { select: { type: true, status: true } } },
    })
    if (!video || video.trashedAt) return { error: t("server.common.videoNotFound") }

    const statuses = video.processingJobs.map((job) => job.status)
    if (statuses.some((status) => status === ProcessingJobStatus.PENDING || status === ProcessingJobStatus.RUNNING)) {
        return { error: t("server.admin.retryInProgress") }
    }
    if (!statuses.includes(ProcessingJobStatus.FAILED)) return { error: t("server.admin.retryNotFailed") }
    if (!(await uploadSourceExists(sourceFileForVideo(video)))) return { error: t("server.admin.retrySourceMissing") }

    // A ready video (encode completed) keeps its renditions: re-run only what failed, and leave it watchable.
    const encodeCompleted = video.processingJobs.some(
        (job) => job.type === ProcessingJobType.ENCODE && job.status === ProcessingJobStatus.COMPLETED,
    )
    const failedTypes = video.processingJobs.filter((job) => job.status === ProcessingJobStatus.FAILED).map((job) => job.type)
    if (encodeCompleted) {
        await enqueueVideoJobs(video.id, failedTypes)
    } else {
        await db.video.update({ where: { id: video.id }, data: { isProcessing: true, isReady: false } })
        await enqueueVideoJobs(video.id)
    }

    await recordVideoAuditLog(AuditScope.ADMIN, "admin.queue_retry", actor.id, video, {
        stages: encodeCompleted ? failedTypes : "all",
    })
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminTab("queue"))
    return { ok: true as const }
}
