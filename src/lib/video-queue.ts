import { ROUTES } from "@/lib/routes"
import { db } from "@/lib/db-client"
import { INTERNAL_TOKEN_HEADER, internalRequestToken } from "@/lib/internal-request"
import { processVideoResolutions } from "@/workers/resolution-worker"
import { processVideoThumbnail } from "@/workers/thumbnail-worker"
import { access, rm } from "fs/promises"
import path from "path"

const queueState = globalThis as unknown as {
    videoQueueRunning?: boolean
    videoQueueCurrentId?: number | null
    videoQueueStage?: string | null
}

export function readVideoQueueActivity() {
    return {
        running: queueState.videoQueueRunning === true,
        currentId: queueState.videoQueueCurrentId ?? null,
        stage: queueState.videoQueueStage ?? null,
    }
}

function reportStage(stage: string) {
    if (queueState.videoQueueStage === stage) return
    queueState.videoQueueStage = stage
    if (queueState.videoQueueCurrentId != null) {
        console.log(`Video ${queueState.videoQueueCurrentId} encoding ${stage}`)
    }
}

type QueuedVideo = {
    id: number
    path: string
    filename: string
}

export function resumeVideoQueue() {
    if (queueState.videoQueueRunning) return
    queueState.videoQueueRunning = true
    void runQueue()
}

async function runQueue() {
    try {
        for (;;) {
            const video = await db.video.findFirst({
                where: { isProcessing: true },
                orderBy: { createdAt: "asc" },
                select: { id: true, path: true, filename: true },
            })
            if (!video) break
            await runOne(video)
        }
    } catch (error) {
        console.error("Video queue stopped:", error)
    } finally {
        queueState.videoQueueRunning = false
    }

    const remaining = await db.video.count({ where: { isProcessing: true } })
    if (remaining > 0) resumeVideoQueue()
}

async function runOne(video: QueuedVideo) {
    queueState.videoQueueCurrentId = video.id
    queueState.videoQueueStage = null
    try {
        await runOneJob(video)
    } finally {
        if (queueState.videoQueueCurrentId === video.id) {
            queueState.videoQueueCurrentId = null
            queueState.videoQueueStage = null
        }
    }
}

async function runOneJob(video: QueuedVideo) {
    const source = sourceFile(video)
    if (!source) {
        await markFinished(video.id, false)
        return
    }

    try {
        await access(source.videopath)
    } catch {
        console.error(`Upload file missing for video ${video.id}`)
        await markFinished(video.id, false)
        return
    }

    try {
        try {
            await processVideoThumbnail(source, reportStage)
        } catch (error) {
            console.error(`Thumbnail failed for video ${video.id}:`, error)
        }
        await processVideoResolutions(source, reportStage)
        await markFinished(video.id, true)
        await rm(source.videopath, { force: true }).catch((error) => {
            console.error(`Could not remove upload file for video ${video.id}:`, error)
        })
    } catch (error) {
        console.error(`Video ${video.id} failed processing:`, error)
        await markFinished(video.id, false)
    }
}

function sourceFile(video: QueuedVideo) {
    const match = video.path.match(/^\/video\/(?:(.+)\/)?([^/]+)\.json\/master\.m3u8$/)
    if (!match) return null
    const folderPath = match[1] ?? ""
    const fileName = match[2]
    const ext = path.extname(video.filename)
    return {
        videoId: video.id,
        folderPath,
        fileName,
        videopath: path.join(process.cwd(), "data", "vod", folderPath, fileName, `upload${ext}`),
    }
}

async function markFinished(videoId: number, ready: boolean) {
    const video = await db.video.update({
        where: { id: videoId },
        data: { isProcessing: false, isReady: ready },
        select: { publicId: true },
    })
    await revalidateVideo(video.publicId)
}

async function revalidateVideo(publicId: string) {
    for (const page of [ROUTES.explore, ROUTES.home, ROUTES.video(publicId)]) {
        try {
            await fetch(`http://127.0.0.1:3000/api/revalidate?path=${encodeURIComponent(page)}`, {
                headers: { [INTERNAL_TOKEN_HEADER]: internalRequestToken() },
            })
        } catch (error) {
            console.error("Failed to revalidate", page, error)
        }
    }
}
