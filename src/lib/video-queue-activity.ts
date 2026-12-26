import { ProcessingJobStatus, ProcessingJobType } from "@/generated/prisma/enums"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import { getValkeyClient } from "@/lib/valkey"
import { ACTIVE_STAGES_KEY } from "@/lib/video-queue-keys"

const log = createLogger("video-queue")

type JobType = (typeof ProcessingJobType)[keyof typeof ProcessingJobType]
type RunningJob = { videoId: number; type: JobType; stage: string | null }

/**
 * Summarizes currently running jobs (from Valkey's active-stages hash, falling back to the DB) with per-video stage labels
 * and a primary video, preferring an encode job.
 */
export async function readVideoQueueActivity() {
    const valkey = getValkeyClient()
    let runningJobs: RunningJob[] = []

    if (valkey) {
        try {
            const entries = await valkey.hvals(ACTIVE_STAGES_KEY)
            runningJobs = entries
                .map((raw) => {
                    try {
                        return JSON.parse(raw) as RunningJob
                    } catch {
                        return null
                    }
                })
                .filter((item): item is RunningJob => item !== null)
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
