import "dotenv/config"
import { access } from "fs/promises"
import { db } from "@/lib/db-client"
import { getSiteSettings } from "@/lib/site-settings"
import { purgeExpiredTrashedVideos } from "@/lib/trash"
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
import { processVideoResolutions } from "@/workers/resolution-worker"
import { processVideoThumbnail } from "@/workers/thumbnail-worker"

const DEFAULT_POLL_MS = 2000

function pollIntervalMs() {
    const parsed = Number(process.env.WORKER_POLL_MS)
    return Number.isFinite(parsed) && parsed >= 250 ? parsed : DEFAULT_POLL_MS
}

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runJob(job: ClaimedJob) {
    const source = sourceFileForVideo(job.video)
    if (!source) {
        await completeJob(job, ProcessingJobStatus.FAILED, "Invalid video path")
        return
    }

    try {
        await access(source.videopath)
    } catch {
        console.error(`[${job.type}] Upload file missing for video ${job.videoId}: ${source.videopath}`)
        await completeJob(job, ProcessingJobStatus.FAILED, "Upload file missing")
        return
    }

    let lastStage: string | null = null
    const reportStage = (stage: string) => {
        if (lastStage === stage) return
        lastStage = stage
        console.log(`[${job.type}] Video ${job.videoId}: ${stage}`)
        void updateJobStage(job.id, stage, { videoId: job.videoId, type: job.type }).catch((error) => {
            console.error(`[${job.type}] Failed to update stage for video ${job.videoId}:`, error)
        })
    }

    try {
        if (job.type === ProcessingJobType.THUMBNAIL) {
            await processVideoThumbnail(source, reportStage)
        } else {
            await processVideoResolutions(source, reportStage)
        }
        await completeJob(job, ProcessingJobStatus.COMPLETED)
        console.log(`[${job.type}] Video ${job.videoId} completed`)
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[${job.type}] Video ${job.videoId} failed:`, error)
        await completeJob(job, ProcessingJobStatus.FAILED, message)
    }
}

async function desiredConcurrency(type: ProcessingJobType) {
    const settings = await getSiteSettings()
    return type === ProcessingJobType.ENCODE
        ? settings.encodeWorkerConcurrency
        : settings.thumbnailWorkerConcurrency
}

export async function startWorker(type: ProcessingJobType) {
    let stopping = false
    const onSignal = (signal: string) => {
        console.log(`[${type}] Received ${signal}, stopping after active jobs finish...`)
        stopping = true
    }
    process.on("SIGTERM", () => onSignal("SIGTERM"))
    process.on("SIGINT", () => onSignal("SIGINT"))

    if (type === ProcessingJobType.THUMBNAIL) {
        await initializeMinio()
    }

    const recovered = await resetStaleRunningJobs(type)
    if (recovered > 0) {
        console.log(`[${type}] Re-queued ${recovered} interrupted job(s)`)
    }

    const pollMs = pollIntervalMs()
    const activeJobs = new Set<Promise<void>>()
    let lastSyncAt = Date.now()
    const SYNC_INTERVAL_MS = 30_000
    let lastTrashPurgeAt = 0
    const TRASH_PURGE_INTERVAL_MS = 60 * 60 * 1000
    let lastConcurrency = await desiredConcurrency(type)
    console.log(`[${type}] Worker ready (backend=${queueBackendName()}, poll=${pollMs}ms, concurrency=${lastConcurrency})`)

    while (!stopping) {
        try {
            if (Date.now() - lastSyncAt >= SYNC_INTERVAL_MS) {
                lastSyncAt = Date.now()
                await syncPendingJobsToValkey(type)
            }
            if (type === ProcessingJobType.ENCODE && Date.now() - lastTrashPurgeAt >= TRASH_PURGE_INTERVAL_MS) {
                lastTrashPurgeAt = Date.now()
                const purged = await purgeExpiredTrashedVideos()
                if (purged > 0) console.log(`[${type}] Purged ${purged} expired trashed video(s)`)
            }
            const concurrency = await desiredConcurrency(type)
            if (concurrency !== lastConcurrency) {
                console.log(`[${type}] Concurrency updated: ${lastConcurrency} -> ${concurrency}`)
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
            console.error(`[${type}] Poll loop error:`, error)
        }
        if (!stopping) await sleep(pollMs)
    }

    if (activeJobs.size > 0) {
        console.log(`[${type}] Waiting for ${activeJobs.size} active job(s) to finish...`)
        await Promise.allSettled(activeJobs)
    }

    await closeValkey()
    await db.$disconnect()
    console.log(`[${type}] Worker stopped`)
}
