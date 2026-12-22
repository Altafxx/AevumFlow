import "dotenv/config"
import { access } from "fs/promises"
import { db } from "@/lib/db-client"
import {
    claimNextJob,
    completeJob,
    ProcessingJobStatus,
    ProcessingJobType,
    resetStaleRunningJobs,
    sourceFileForVideo,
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
        void updateJobStage(job.id, stage).catch((error) => {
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

export async function startWorker(type: ProcessingJobType) {
    let stopping = false
    const onSignal = (signal: string) => {
        console.log(`[${type}] Received ${signal}, stopping after current job...`)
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
    console.log(`[${type}] Worker ready (poll=${pollMs}ms)`)

    while (!stopping) {
        try {
            const job = await claimNextJob(type)
            if (job) {
                await runJob(job)
                continue
            }
        } catch (error) {
            console.error(`[${type}] Poll loop error:`, error)
        }
        if (!stopping) await sleep(pollMs)
    }

    await db.$disconnect()
    console.log(`[${type}] Worker stopped`)
}
