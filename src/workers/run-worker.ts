import "dotenv/config"
import { access } from "fs/promises"
import { db } from "@/lib/db-client"
import { getSiteSettings } from "@/lib/site-settings"
import { purgeExpiredTrashedVideos } from "@/lib/trash"
import { pruneStaleRows } from "@/lib/row-retention"
import { closeValkey } from "@/lib/valkey"
import {
    claimNextJob,
    completeJob,
    ProcessingJobStatus,
    ProcessingJobType,
    queueBackendName,
    resetStaleRunningJobs,
    sourceFileForVideo,
    syncPendingJobsToValkey,
    updateJobStage,
    type ClaimedJob,
} from "@/lib/video-queue"
import { initializeMinio } from "@/lib/thumbnail-storage"
import { createLogger } from "@/lib/logger"
import { processVideoResolutions } from "@/workers/resolution-worker"
import { processVideoThumbnail } from "@/workers/thumbnail-worker"

const log = createLogger("worker")

const DEFAULT_POLL_MS = 2000

function pollIntervalMs() {
    const parsed = Number(process.env.WORKER_POLL_MS)
    return Number.isFinite(parsed) && parsed >= 250 ? parsed : DEFAULT_POLL_MS
}

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Executes a single claimed thumbnail or encode job, reporting stage progress and marking completion or failure. */
async function runJob(job: ClaimedJob) {
    const source = sourceFileForVideo(job.video)
    if (!source) {
        await completeJob(job, ProcessingJobStatus.FAILED, "Invalid video path")
        return
    }

    try {
        await access(source.videopath)
    } catch {
        log.error("Upload file missing for video", { jobType: job.type, videoId: job.videoId, videopath: source.videopath })
        await completeJob(job, ProcessingJobStatus.FAILED, "Upload file missing")
        return
    }

    let lastStage: string | null = null
    const reportStage = (stage: string) => {
        if (lastStage === stage) return
        lastStage = stage
        log.info("Job stage updated", { jobType: job.type, videoId: job.videoId, stage })
        void updateJobStage(job.id, stage, { videoId: job.videoId, type: job.type }).catch((error) => {
            log.error("Failed to update stage for video", { jobType: job.type, videoId: job.videoId, err: error })
        })
    }

    try {
        if (job.type === ProcessingJobType.THUMBNAIL) {
            await processVideoThumbnail(source, reportStage)
        } else {
            await processVideoResolutions(source, reportStage)
        }
        await completeJob(job, ProcessingJobStatus.COMPLETED)
        log.info("Job completed", { jobType: job.type, videoId: job.videoId })
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.error("Job failed", { jobType: job.type, videoId: job.videoId, err: error })
        await completeJob(job, ProcessingJobStatus.FAILED, message)
    }
}

async function desiredConcurrency(type: ProcessingJobType) {
    const settings = await getSiteSettings()
    return type === ProcessingJobType.ENCODE
        ? settings.encodeWorkerConcurrency
        : settings.thumbnailWorkerConcurrency
}

/** Runs the polling loop for the given worker type (encode or thumbnail), respecting dynamic concurrency, Valkey sync, and hourly trash purges. */
export async function startWorker(type: ProcessingJobType) {
    let stopping = false
    const onSignal = (signal: string) => {
        log.info("Received shutdown signal, stopping after active jobs finish", { jobType: type, signal })
        stopping = true
    }
    process.on("SIGTERM", () => onSignal("SIGTERM"))
    process.on("SIGINT", () => onSignal("SIGINT"))

    if (type === ProcessingJobType.THUMBNAIL) {
        await initializeMinio()
    }

    const recovered = await resetStaleRunningJobs(type)
    if (recovered > 0) {
        log.info("Re-queued interrupted jobs", { jobType: type, recovered })
    }

    const pollMs = pollIntervalMs()
    const activeJobs = new Set<Promise<void>>()
    let lastSyncAt = Date.now()
    const SYNC_INTERVAL_MS = 30_000
    let lastTrashPurgeAt = 0
    const TRASH_PURGE_INTERVAL_MS = 60 * 60 * 1000
    let lastConcurrency = await desiredConcurrency(type)
    log.info("Worker ready", { jobType: type, backend: queueBackendName(), pollMs, concurrency: lastConcurrency })

    while (!stopping) {
        try {
            if (Date.now() - lastSyncAt >= SYNC_INTERVAL_MS) {
                lastSyncAt = Date.now()
                await syncPendingJobsToValkey(type)
            }
            if (type === ProcessingJobType.ENCODE && Date.now() - lastTrashPurgeAt >= TRASH_PURGE_INTERVAL_MS) {
                lastTrashPurgeAt = Date.now()
                const purged = await purgeExpiredTrashedVideos()
                if (purged > 0) log.info("Purged expired trashed videos", { jobType: type, purged })
                const pruned = await pruneStaleRows()
                if (pruned.playbackDedupes + pruned.userSessions > 0) log.info("Pruned stale rows", { jobType: type, ...pruned })
            }
            const concurrency = await desiredConcurrency(type)
            if (concurrency !== lastConcurrency) {
                log.info("Concurrency updated", { jobType: type, from: lastConcurrency, to: concurrency })
                lastConcurrency = concurrency
            }

            while (!stopping && activeJobs.size < concurrency) {
                const job = await claimNextJob(type)
                if (!job) break
                const task = runJob(job).finally(() => {
                    activeJobs.delete(task)
                })
                activeJobs.add(task)
            }
        } catch (error) {
            log.error("Poll loop error", { jobType: type, err: error })
        }
        if (!stopping) await sleep(pollMs)
    }

    if (activeJobs.size > 0) {
        log.info("Waiting for active jobs to finish", { jobType: type, active: activeJobs.size })
        await Promise.allSettled(activeJobs)
    }

    await closeValkey()
    await db.$disconnect()
    log.info("Worker stopped", { jobType: type })
}
