import "dotenv/config"
import { access } from "fs/promises"
import { hostname } from "node:os"
import { db } from "@/lib/db-client"
import { getSiteSettings } from "@/lib/site-settings"
import { purgeExpiredTrashedVideos } from "@/lib/trash"
import { pruneStaleRows } from "@/lib/row-retention"
import { closeValkey } from "@/lib/valkey"
import {
    claimNextJob,
    completeJob,
    heartbeatJobs,
    ProcessingJobStatus,
    ProcessingJobType,
    queueBackendName,
    resetStaleRunningJobs,
    sourceFileForVideo,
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

/** Waits for all active jobs to settle while continuing to heartbeat them so no other replica re-queues a draining job. */
export async function drainActiveJobs(
    activeJobs: Map<number, Promise<void>>,
    heartbeat: (jobIds: number[]) => Promise<void>,
    pollMs: number,
    onHeartbeatError?: (error: unknown) => void,
) {
    while (activeJobs.size > 0) {
        await heartbeat([...activeJobs.keys()]).catch((error) => {
            onHeartbeatError?.(error)
        })
        await Promise.race([Promise.allSettled([...activeJobs.values()]), sleep(pollMs)])
    }
}

/** Claims jobs up to `concurrency`, starts them with error isolation, and tracks them in `activeJobs`. */
export async function claimAvailableJobs(options: {
    type: ProcessingJobType
    workerId: string
    concurrency: number
    isStopping: () => boolean
    activeJobs: Map<number, Promise<void>>
    claim: (type: ProcessingJobType, workerId: string) => Promise<ClaimedJob | null>
    execute: (job: ClaimedJob) => Promise<void>
    onRunnerError: (job: ClaimedJob, error: unknown) => void
}) {
    while (!options.isStopping() && options.activeJobs.size < options.concurrency) {
        const job = await options.claim(options.type, options.workerId)
        if (!job) break
        const task = options
            .execute(job)
            .catch((error) => {
                options.onRunnerError(job, error)
            })
            .finally(() => {
                options.activeJobs.delete(job.id)
            })
        options.activeJobs.set(job.id, task)
    }
}

/** Runs the polling loop for the given worker type (encode or thumbnail), respecting dynamic concurrency, Valkey sync, and hourly trash purges. */
export async function startWorker(type: ProcessingJobType) {
    let stopping = false
    const workerId = process.env.WORKER_ID?.trim() || hostname()
    const onSignal = (signal: string) => {
        log.info("Received shutdown signal, stopping after active jobs finish", { jobType: type, signal, workerId })
        stopping = true
    }
    process.on("SIGTERM", () => onSignal("SIGTERM"))
    process.on("SIGINT", () => onSignal("SIGINT"))

    if (type === ProcessingJobType.THUMBNAIL) {
        await initializeMinio()
    }

    const recovered = await resetStaleRunningJobs(type, workerId)
    if (recovered > 0) {
        log.info("Re-queued interrupted jobs", { jobType: type, workerId, recovered })
    }

    const pollMs = pollIntervalMs()
    // Active jobs by job id. Each heartbeats its row on every poll, so other replicas never re-queue a live job.
    const activeJobs = new Map<number, Promise<void>>()
    let lastRecoveryAt = Date.now()
    const RECOVERY_INTERVAL_MS = 30_000
    let lastTrashPurgeAt = 0
    const TRASH_PURGE_INTERVAL_MS = 60 * 60 * 1000
    let lastConcurrency = await desiredConcurrency(type)
    log.info("Worker ready", { jobType: type, workerId, backend: queueBackendName(), pollMs, concurrency: lastConcurrency })

    while (!stopping) {
        try {
            await heartbeatJobs([...activeJobs.keys()])
            if (Date.now() - lastRecoveryAt >= RECOVERY_INTERVAL_MS) {
                lastRecoveryAt = Date.now()
                // Recovers jobs whose worker died (no heartbeat for a full lease) and resyncs Valkey's pending list.
                const recovered = await resetStaleRunningJobs(type)
                if (recovered > 0) log.info("Re-queued abandoned jobs", { jobType: type, recovered })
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

            await claimAvailableJobs({
                type,
                workerId,
                concurrency,
                isStopping: () => stopping,
                activeJobs,
                claim: claimNextJob,
                execute: runJob,
                onRunnerError: (job, error) => {
                    log.error("Job runner failed unexpectedly", { jobType: type, videoId: job.videoId, err: error })
                },
            })
        } catch (error) {
            log.error("Poll loop error", { jobType: type, err: error })
        }
        if (!stopping) await sleep(pollMs)
    }

    if (activeJobs.size > 0) {
        log.info("Waiting for active jobs to finish", { jobType: type, active: activeJobs.size })
        // Keep heartbeating while draining, so a long encode is not mistaken for an abandoned job and run twice.
        await drainActiveJobs(activeJobs, heartbeatJobs, pollMs, (error) => {
            log.error("Heartbeat failed while draining", { jobType: type, err: error })
        })
    }

    await closeValkey()
    await db.$disconnect()
    log.info("Worker stopped", { jobType: type })
}
