import {
    ProcessingJobStatus as PrismaProcessingJobStatus,
    ProcessingJobType as PrismaProcessingJobType,
} from "@/generated/prisma/enums"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("video-queue")
import { INTERNAL_TOKEN_HEADER, internalRequestToken } from "@/lib/internal-request"
import { ROUTES } from "@/lib/routes"
import { getValkeyClient, isValkeyEnabled } from "@/lib/valkey"
import type { VideoJob } from "@/workers/resolution-worker"
import { rm } from "fs/promises"
import path from "path"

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

const KEY_PREFIX = "aevumflow"
const queueKey = (type: ProcessingJobType) => `${KEY_PREFIX}:queue:${type}`
const processingKey = (type: ProcessingJobType) => `${KEY_PREFIX}:processing:${type}`
const ACTIVE_STAGES_KEY = `${KEY_PREFIX}:active`

/** Reports which queue backend is active: Valkey when configured, otherwise the SQLite DB queue. */
export function queueBackendName(): "valkey" | "sqlite" {
    return isValkeyEnabled() ? "valkey" : "sqlite"
}

/**
 * Upserts PENDING thumbnail and encode jobs for a video (resetting any previous run) and pushes them onto Valkey when enabled.
 * The DB row is the source of truth; a failed Valkey push is logged and later recovered by `syncPendingJobsToValkey`.
 */
export async function enqueueVideoJobs(videoId: number) {
    const valkey = getValkeyClient()
    for (const type of [ProcessingJobType.THUMBNAIL, ProcessingJobType.ENCODE]) {
        const job = await db.processingJob.upsert({
            where: { videoId_type: { videoId, type } },
            create: { videoId, type, status: ProcessingJobStatus.PENDING },
            update: {
                status: ProcessingJobStatus.PENDING,
                stage: null,
                error: null,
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

/**
 * Requeues jobs of a type left RUNNING by an interrupted worker: moves Valkey processing entries back to the queue front,
 * resets RUNNING DB rows to PENDING, and resyncs Valkey. Returns the number of jobs requeued.
 */
export async function resetStaleRunningJobs(type: ProcessingJobType) {
    const valkey = getValkeyClient()
    let requeued = 0

    if (valkey) {
        try {
            // Move any interrupted jobs from processing list back to the front of the queue.
            for (;;) {
                const moved = await valkey.lmove(processingKey(type), queueKey(type), "RIGHT", "LEFT")
                if (!moved) break
                await valkey.hdel(ACTIVE_STAGES_KEY, moved)
                requeued += 1
            }
        } catch (error) {
            log.error("Failed to requeue stale jobs in Valkey", { jobType: type, err: error })
        }
    }

    const result = await db.processingJob.updateMany({
        where: { type, status: ProcessingJobStatus.RUNNING },
        data: { status: ProcessingJobStatus.PENDING, stage: null },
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
export async function claimNextJob(type: ProcessingJobType): Promise<ClaimedJob | null> {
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
 * Marks a claimed job COMPLETED or FAILED, clears its Valkey bookkeeping, updates the video's ready state after encoding,
 * and revalidates its pages. Deletes the uploaded source file once encoding succeeded and the thumbnail job has finished.
 */
export async function completeJob(
    job: ClaimedJob,
    status: typeof ProcessingJobStatus.COMPLETED | typeof ProcessingJobStatus.FAILED,
    error?: string,
) {
    const valkey = getValkeyClient()
    if (valkey) {
        await Promise.all([
            valkey.lrem(processingKey(job.type), 1, String(job.id)),
            valkey.hdel(ACTIVE_STAGES_KEY, String(job.id)),
        ])
    }

    await db.processingJob.update({
        where: { id: job.id },
        data: {
            status,
            stage: null,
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
        await db.video.updateMany({
            where: { id: job.videoId },
            data: { isProcessing: false, isReady: ready },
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
    }
}

/**
 * Summarizes currently running jobs (from Valkey's active-stages hash, falling back to the DB) with per-video stage labels
 * and a primary video, preferring an encode job.
 */
export async function readVideoQueueActivity() {
    const valkey = getValkeyClient()
    let runningJobs: { videoId: number; type: ProcessingJobType; stage: string | null }[] = []

    if (valkey) {
        try {
            const entries = await valkey.hvals(ACTIVE_STAGES_KEY)
            runningJobs = entries
                .map((raw) => {
                    try {
                        return JSON.parse(raw) as { videoId: number; type: ProcessingJobType; stage: string | null }
                    } catch {
                        return null
                    }
                })
                .filter((item): item is { videoId: number; type: ProcessingJobType; stage: string | null } => item !== null)
        } catch (error) {
            log.error("Failed to read active stages from Valkey, falling back to DB", { err: error })
            runningJobs = await db.processingJob.findMany({
                where: { status: ProcessingJobStatus.RUNNING },
                orderBy: { startedAt: "asc" },
                select: { videoId: true, type: true, stage: true },
            })
        }
    } else {
        runningJobs = await db.processingJob.findMany({
            where: { status: ProcessingJobStatus.RUNNING },
            orderBy: { startedAt: "asc" },
            select: { videoId: true, type: true, stage: true },
        })
    }

    const activeByVideoId = new Map<number, string | null>()
    for (const job of runningJobs) {
        const label = job.stage ?? (job.type === ProcessingJobType.THUMBNAIL ? "Thumbnail" : "Encoding")
        const existing = activeByVideoId.get(job.videoId)
        activeByVideoId.set(job.videoId, existing ? `${existing}, ${label}` : label)
    }

    const primary = runningJobs.find((job) => job.type === ProcessingJobType.ENCODE) ?? runningJobs[0] ?? null
    return {
        running: runningJobs.length > 0,
        currentId: primary?.videoId ?? null,
        stage: primary ? (activeByVideoId.get(primary.videoId) ?? null) : null,
        activeByVideoId,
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
