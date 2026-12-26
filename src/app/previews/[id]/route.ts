import { fetchVideoByIDWithAuth } from "@/lib/video-queries"
import { readThumbnail } from "@/lib/thumbnail-storage"
import {
    previewGifFile,
    previewVideoFile,
    videoStorageKey,
} from "@/lib/video-preview-files"
import { createReadStream } from "fs"
import { readFile, stat } from "fs/promises"
import { Readable } from "stream"
import { NextRequest, NextResponse } from "next/server"

export const dynamic = "force-dynamic"

/** Streams an MP4 preview file, supporting HTTP Range requests for partial-content playback. */
function fileResponse(filePath: string, size: number, request: NextRequest) {
    const range = request.headers.get("range")
    if (range) {
        const [startText, endText] = range.replace(/bytes=/, "").split("-")
        const start = Number(startText)
        const end = endText ? Number(endText) : Math.min(start + 1024 * 1024 - 1, size - 1)
        if (!Number.isInteger(start) || start < 0 || start >= size || end < start) {
            return new NextResponse(null, { status: 416 })
        }

        const stream = createReadStream(filePath, { start, end })
        const headers = new Headers({
            "Content-Type": "video/mp4",
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Content-Length": String(end - start + 1),
            "Cache-Control": "private, max-age=3600",
        })
        return new NextResponse(Readable.toWeb(stream) as ReadableStream, { status: 206, headers })
    }

    const stream = createReadStream(filePath)
    const headers = new Headers({
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(size),
        "Cache-Control": "private, max-age=3600",
    })
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, { status: 200, headers })
}

/** Serves a video's thumbnail (from private MinIO), hover GIF, or MP4 preview after running the same watch access check as the video. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const { id } = await context.params
    if (!id.trim()) {
        return new NextResponse(null, { status: 404 })
    }

    const kind = request.nextUrl.searchParams.get("kind")
    const video = await fetchVideoByIDWithAuth(id)
    const storageKey = video ? videoStorageKey(video.path) : null
    if (!video || !storageKey) {
        return new NextResponse(null, { status: 404 })
    }

    try {
        if (kind === "thumbnail") {
            const thumbnail = await readThumbnail(video.thumbnail)
            if (!thumbnail) return new NextResponse(null, { status: 404 })
            return new NextResponse(Readable.toWeb(thumbnail) as ReadableStream, {
                headers: {
                    "Content-Type": "image/webp",
                    "Cache-Control": "private, max-age=3600",
                },
            })
        }

        if (kind === "gif") {
            const gifFile = previewGifFile(storageKey)
            if (!gifFile) return new NextResponse(null, { status: 404 })
            const body = await readFile(gifFile)
            return new NextResponse(new Uint8Array(body), {
                headers: {
                    "Content-Type": "image/gif",
                    "Cache-Control": "private, max-age=3600",
                },
            })
        }

        if (kind === "video") {
            const filePath = previewVideoFile(storageKey)
            const info = await stat(filePath)
            return fileResponse(filePath, info.size, request)
        }
    } catch {
        return new NextResponse(null, { status: 404 })
    }

    return new NextResponse(null, { status: 404 })
}
