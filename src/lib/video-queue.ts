import {
    ProcessingJobStatus as PrismaProcessingJobStatus,
    ProcessingJobType as PrismaProcessingJobType,
} from "@/generated/prisma/enums"
import { db } from "@/lib/db-client"
import { INTERNAL_TOKEN_HEADER, internalRequestToken } from "@/lib/internal-request"
import { ROUTES } from "@/lib/routes"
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

export async function enqueueVideoJobs(videoId: number) {
    for (const type of [ProcessingJobType.THUMBNAIL, ProcessingJobType.ENCODE]) {
        await db.processingJob.upsert({
            where: { videoId_type: { videoId, type } },
            create: { videoId, type, status: ProcessingJobStatus.PENDING },
            update: {
                status: ProcessingJobStatus.PENDING,
                stage: null,
                error: null,
                startedAt: null,
                completedAt: null,
            },
        })
    }
}

export async function resetStaleRunningJobs(type: ProcessingJobType) {
    const result = await db.processingJob.updateMany({
        where: { type, status: ProcessingJobStatus.RUNNING },
        data: { status: ProcessingJobStatus.PENDING, stage: null },
    })
    return result.count
}

export async function claimNextJob(type: ProcessingJobType): Promise<ClaimedJob | null> {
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

export async function updateJobStage(jobId: number, stage: string) {
    await db.processingJob.updateMany({
        where: { id: jobId, status: ProcessingJobStatus.RUNNING },
        data: { stage },
    })
}

export async function completeJob(
    job: ClaimedJob,
    status: typeof ProcessingJobStatus.COMPLETED | typeof ProcessingJobStatus.FAILED,
    error?: string,
) {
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
                console.error(`Could not remove upload file for video ${job.videoId}:`, err)
            })
        }
    }
}

export async function readVideoQueueActivity() {
    const runningJobs = await db.processingJob.findMany({
        where: { status: ProcessingJobStatus.RUNNING },
        orderBy: { startedAt: "asc" },
        select: { videoId: true, type: true, stage: true },
    })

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

async function revalidateVideo(publicId: string) {
    const baseUrl = (process.env.APP_INTERNAL_URL?.trim() || "http://127.0.0.1:3000").replace(/\/+$/, "")
    for (const page of [ROUTES.explore, ROUTES.home, ROUTES.video(publicId)]) {
        try {
            await fetch(`${baseUrl}/api/revalidate?path=${encodeURIComponent(page)}`, {
                headers: { [INTERNAL_TOKEN_HEADER]: internalRequestToken() },
            })
        } catch (error) {
            console.error("Failed to revalidate", page, error)
        }
    }
}
