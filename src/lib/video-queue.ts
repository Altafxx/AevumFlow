import {
    ProcessingJobStatus as PrismaProcessingJobStatus,
    ProcessingJobType as PrismaProcessingJobType,
} from "@/generated/prisma/enums"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("video-queue")
import { INTERNAL_TOKEN_HEADER, internalRequestToken } from "@/lib/internal-request"
import { ROUTES } from "@/lib/routes"
import { getValkeyClient, isValkeyEnabled } from "@/lib/valkey"
import { removeEncodeOutputs } from "@/lib/encode-outputs"
import { refreshVideoStorage } from "@/lib/storage-usage"
import { ACTIVE_STAGES_KEY, processingKey, queueKey } from "@/lib/video-queue-keys"
import { JOB_LEASE_MS, MAX_JOB_ATTEMPTS } from "@/lib/worker-limits"
import type { VideoJob } from "@/workers/resolution-worker"
import { rm } from "fs/promises"
import path from "path"

export { readVideoQueueActivity } from "@/lib/video-queue-activity"

export const ProcessingJobType = PrismaProcessingJobType
export type ProcessingJobType = (typeof ProcessingJobType)[keyof typeof ProcessingJobType]

export const ProcessingJobStatus = PrismaProcessingJobStatus
export type ProcessingJobStatus = (typeof ProcessingJobStatus)[keyof typeof ProcessingJobStatus]

export type ClaimedJob = {
    id: number
    videoId: number
    type: ProcessingJobType
    video: {
        id: number
        publicId: string
        path: string
        filename: string
    }
}

/** Reports which queue backend is active: Valkey when configured, otherwise the SQLite DB queue. */
export function queueBackendName(): "valkey" | "sqlite" {
    return isValkeyEnabled() ? "valkey" : "sqlite"
}

/**
 * Upserts PENDING jobs of the given types (thumbnail and encode by default) for a video, resetting any previous run and its attempt count,
 * and pushes them onto Valkey when enabled. The DB row is the source of truth; a failed Valkey push is logged and later recovered by `syncPendingJobsToValkey`.
 */
export async function enqueueVideoJobs(
    videoId: number,
    types: ProcessingJobType[] = [ProcessingJobType.THUMBNAIL, ProcessingJobType.ENCODE],
) {
    const valkey = getValkeyClient()
    for (const type of types) {
        const job = await db.processingJob.upsert({
            where: { videoId_type: { videoId, type } },
            create: { videoId, type, status: ProcessingJobStatus.PENDING },
            update: {
                status: ProcessingJobStatus.PENDING,
                stage: null,
                error: null,
                attempts: 0,
                startedAt: null,
                completedAt: null,
            },
            select: { id: true },
        })
        if (valkey) {
            try {
                await valkey.rpush(queueKey(type), String(job.id))
            } catch (error) {
                log.error("Failed to enqueue job in Valkey; DB row saved for worker sync", { jobType: type, jobId: job.id, err: error })
            }
        }
    }
}

/** Pushes any PENDING DB jobs that are missing from Valkey's queue/processing lists. */
export async function syncPendingJobsToValkey(type: ProcessingJobType) {
    const valkey = getValkeyClient()
    if (!valkey) return 0

    try {
        const pending = await db.processingJob.findMany({
            where: { type, status: ProcessingJobStatus.PENDING },
            orderBy: { createdAt: "asc" },
            select: { id: true },
        })
        if (pending.length === 0) return 0

        const [queued, processing] = await Promise.all([
            valkey.lrange(queueKey(type), 0, -1),
            valkey.lrange(processingKey(type), 0, -1),
        ])
        const present = new Set([...queued, ...processing])
        let added = 0
        for (const item of pending) {
            const id = String(item.id)
            if (!present.has(id)) {
                await valkey.rpush(queueKey(type), id)
                added += 1
            }
        }
        return added
    } catch (error) {
        log.error("Failed to sync pending jobs to Valkey", { jobType: type, err: error })
        return 0
    }
}

/** Refreshes the heartbeat of jobs this worker is still running, so other replicas leave them alone. */
export async function heartbeatJobs(jobIds: number[]) {
    if (jobIds.length === 0) return
    await db.processingJob.updateMany({
        where: { id: { in: jobIds }, status: ProcessingJobStatus.RUNNING },
        data: { heartbeatAt: new Date() },
    })
}

/**
 * Recovers RUNNING jobs of a type whose worker stopped heartbeating (no heartbeat for `JOB_LEASE_MS`, or never claimed by a
 * heartbeating worker). Abandoned jobs that already used `MAX_JOB_ATTEMPTS` are marked FAILED; the rest return to PENDING. On
 * Valkey, a processing-list entry is moved back to the queue front only when its database row is no longer live. Live jobs of
 * other replicas are never touched. Returns the number requeued.
 */
export async function resetStaleRunningJobs(type: ProcessingJobType, ownWorkerId?: string) {
    const valkey = getValkeyClient()
    const cutoff = new Date(Date.now() - JOB_LEASE_MS)
    const abandoned: Prisma.ProcessingJobWhereInput = {
        OR: [{ heartbeatAt: null }, { heartbeatAt: { lt: cutoff } }, ...(ownWorkerId ? [{ workerId: ownWorkerId }] : [])],
    }
    let requeued = 0

    const exhausted = await db.processingJob.findMany({
        where: { type, status: ProcessingJobStatus.RUNNING, attempts: { gte: MAX_JOB_ATTEMPTS }, ...abandoned },
        select: { id: true, videoId: true, type: true, video: { select: { id: true, publicId: true, path: true, filename: true } } },
    })
    for (const job of exhausted) {
        log.warn("Job interrupted too many times, marking failed", { jobType: type, jobId: job.id, videoId: job.videoId })
        await completeJob(job, ProcessingJobStatus.FAILED, `Worker stopped during ${MAX_JOB_ATTEMPTS} attempts`)
    }

    if (valkey) {
        try {
            for (const rawId of await valkey.lrange(processingKey(type), 0, -1)) {
                const jobId = Number(rawId)
                const row = Number.isInteger(jobId)
                    ? await db.processingJob.findUnique({ where: { id: jobId }, select: { type: true, status: true, heartbeatAt: true, workerId: true } })
                    : null
                const running = row?.type === type && row.status === ProcessingJobStatus.RUNNING
                const ownedByCaller = Boolean(ownWorkerId && row?.workerId === ownWorkerId)
                if (running && !ownedByCaller && row.heartbeatAt != null && row.heartbeatAt >= cutoff) continue
                await valkey.lrem(processingKey(type), 1, rawId)
                await valkey.hdel(ACTIVE_STAGES_KEY, rawId)
                // A leftover entry for a finished job (Valkey cleanup failed in completeJob) is only dropped, never requeued.
                if (!running) continue
                await valkey.lpush(queueKey(type), rawId)
                requeued += 1
            }
        } catch (error) {
            log.error("Failed to requeue stale jobs in Valkey", { jobType: type, err: error })
        }
    }

    const result = await db.processingJob.updateMany({
        where: { type, status: ProcessingJobStatus.RUNNING, ...abandoned },
        data: { status: ProcessingJobStatus.PENDING, stage: null, workerId: null },
    })

    if (valkey) {
        await syncPendingJobsToValkey(type)
    }

    return Math.max(requeued, result.count)
}

/**
 * Atomically claims the next PENDING job of a type (from the Valkey list when enabled, else the oldest DB row), marking it
 * RUNNING and incrementing attempts. Stale or invalid Valkey entries are dropped; returns null when the queue is empty.
 */
export async function claimNextJob(type: ProcessingJobType, workerId?: string): Promise<ClaimedJob | null> {
    const valkey = getValkeyClient()
    if (valkey) {
        for (;;) {
            const rawId = await valkey.lmove(queueKey(type), processingKey(type), "LEFT", "RIGHT")
            if (!rawId) return null
            const jobId = Number(rawId)
            if (!Number.isInteger(jobId)) {
                await valkey.lrem(processingKey(type), 1, rawId)
                continue
            }

            const candidate = await db.processingJob.findUnique({
                where: { id: jobId },
                select: {
                    id: true,
                    videoId: true,
                    type: true,
                    status: true,
                    video: { select: { id: true, publicId: true, path: true, filename: true } },
                },
            })

            if (!candidate || candidate.type !== type || candidate.status !== ProcessingJobStatus.PENDING) {
                await valkey.lrem(processingKey(type), 1, rawId)
                continue
            }

            const claimed = await db.processingJob.updateMany({
                where: { id: candidate.id, status: ProcessingJobStatus.PENDING },
                data: {
                    status: ProcessingJobStatus.RUNNING,
                    stage: null,
                    error: null,
                    attempts: { increment: 1 },
                    startedAt: new Date(),
                    heartbeatAt: new Date(),
                    workerId: workerId ?? null,
                    completedAt: null,
                },
            })

            if (claimed.count === 1) {
                await valkey.hset(
                    ACTIVE_STAGES_KEY,
                    String(candidate.id),
                    JSON.stringify({ videoId: candidate.videoId, type: candidate.type, stage: null }),
                )
                return {
                    id: candidate.id,
                    videoId: candidate.videoId,
                    type: candidate.type,
                    video: candidate.video,
                }
            }

            await valkey.lrem(processingKey(type), 1, rawId)
        }
    }

    for (;;) {
        const candidate = await db.processingJob.findFirst({
            where: { type, status: ProcessingJobStatus.PENDING },
            orderBy: { createdAt: "asc" },
            select: {
                id: true,
                videoId: true,
                type: true,
                video: { select: { id: true, publicId: true, path: true, filename: true } },
            },
        })
        if (!candidate) return null

        const claimed = await db.processingJob.updateMany({
            where: { id: candidate.id, status: ProcessingJobStatus.PENDING },
            data: {
                status: ProcessingJobStatus.RUNNING,
                stage: null,
                error: null,
                attempts: { increment: 1 },
                startedAt: new Date(),
                heartbeatAt: new Date(),
                workerId: workerId ?? null,
                completedAt: null,
            },
        })
        if (claimed.count === 1) return candidate
    }
}

/** Records a running job's current stage label in the DB and, when `meta` is given, in Valkey's active-stages hash. */
export async function updateJobStage(jobId: number, stage: string, meta?: { videoId: number; type: ProcessingJobType }) {
    const valkey = getValkeyClient()
    if (valkey && meta) {
        await valkey.hset(
            ACTIVE_STAGES_KEY,
            String(jobId),
            JSON.stringify({ videoId: meta.videoId, type: meta.type, stage }),
        )
    }
    await db.processingJob.updateMany({
        where: { id: jobId, status: ProcessingJobStatus.RUNNING },
        data: { stage },
    })
}

/**
 * Marks a claimed job COMPLETED or FAILED (keeping the failed stage), clears its Valkey bookkeeping, updates the video's ready state
 * after encoding, removes partial renditions of a failed encode, and revalidates its pages. Deletes the uploaded source file once
 * encoding succeeded and the thumbnail job has finished.
 */
export async function completeJob(
    job: ClaimedJob,
    status: typeof ProcessingJobStatus.COMPLETED | typeof ProcessingJobStatus.FAILED,
    error?: string,
) {
    // Valkey bookkeeping is best effort: a failure here must not leave the database row RUNNING. Recovery requeues any leftover entry.
    const valkey = getValkeyClient()
    if (valkey) {
        try {
            await Promise.all([
                valkey.lrem(processingKey(job.type), 1, String(job.id)),
                valkey.hdel(ACTIVE_STAGES_KEY, String(job.id)),
            ])
        } catch (error) {
            log.error("Could not clear Valkey bookkeeping for job; database completion continues", { jobId: job.id, err: error })
        }
    }

    await db.processingJob.update({
        where: { id: job.id },
        data: {
            status,
            ...(status === ProcessingJobStatus.FAILED ? {} : { stage: null }),
            error: error ? error.slice(0, 1000) : null,
            completedAt: new Date(),
        },
    })

    const jobs = await db.processingJob.findMany({
        where: { videoId: job.videoId },
        select: { type: true, status: true },
    })
    const encodeJob = jobs.find((item) => item.type === ProcessingJobType.ENCODE)
    const thumbnailJob = jobs.find((item) => item.type === ProcessingJobType.THUMBNAIL)

    if (job.type === ProcessingJobType.ENCODE) {
        const ready = status === ProcessingJobStatus.COMPLETED
        const source = ready ? null : sourceFileForVideo(job.video)
        if (source) await removeEncodeOutputs(source)
        await db.video.updateMany({
            where: { id: job.videoId },
            data: { isProcessing: false, isReady: ready, storageBytes: null },
        })
        await revalidateVideo(job.video.publicId)
    } else if (status === ProcessingJobStatus.COMPLETED) {
        await revalidateVideo(job.video.publicId)
    }

    const encodeDone = encodeJob?.status === ProcessingJobStatus.COMPLETED
    const thumbnailTerminal =
        !thumbnailJob ||
        thumbnailJob.status === ProcessingJobStatus.COMPLETED ||
        thumbnailJob.status === ProcessingJobStatus.FAILED

    if (encodeDone && thumbnailTerminal) {
        const source = sourceFileForVideo(job.video)
        if (source) {
            await rm(source.videopath, { force: true }).catch((err) => {
                log.error("Could not remove upload file for video", { videoId: job.videoId, err })
            })
        }
        await refreshVideoStorage(job.videoId, job.video.path).catch((err) => {
            log.error("Could not cache video storage", { videoId: job.videoId, err })
        })
    }
}

/** Derives the uploaded source file location under `data/vod` from a video's playback path; null if the path is unrecognized. */
export function sourceFileForVideo(video: { id: number; path: string; filename: string }): VideoJob | null {
    const match = video.path.match(/^\/video\/(?:(.+)\/)?([^/]+)\.json\/master\.m3u8$/)
    if (!match) return null
    const storageDir = match[1] ?? ""
    const fileName = match[2]
    const ext = path.extname(video.filename)
    return {
        videoId: video.id,
        storageDir,
        fileName,
        videopath: path.join(process.cwd(), "data", "vod", storageDir, fileName, `upload${ext}`),
    }
}

/** Asks the app's internal revalidate endpoint to refresh Explore, Home, and the video page; failures are only logged. */
async function revalidateVideo(publicId: string) {
    const baseUrl = (process.env.APP_INTERNAL_URL?.trim() || "http://127.0.0.1:3000").replace(/\/+$/, "")
    for (const page of [ROUTES.explore, ROUTES.home, ROUTES.video(publicId)]) {
        try {
            await fetch(`${baseUrl}/api/revalidate?path=${encodeURIComponent(page)}`, {
                headers: { [INTERNAL_TOKEN_HEADER]: internalRequestToken() },
            })
        } catch (error) {
            log.error("Failed to revalidate page", { page, err: error })
        }
    }
}
