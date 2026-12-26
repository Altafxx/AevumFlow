import { readdir, stat } from "fs/promises"
import { join } from "path"
import { db } from "@/lib/db-client"
import { previewGifFile, videoStorageKey } from "@/lib/video-preview-files"

/** Recursively sums file sizes under a path; missing or unreadable paths count as 0. */
async function pathBytes(target: string): Promise<number> {
    try {
        const info = await stat(target)
        if (info.isFile()) return info.size
        if (!info.isDirectory()) return 0
        const names = await readdir(target)
        const sizes = await Promise.all(names.map((name) => pathBytes(join(target, name))))
        return sizes.reduce((total, size) => total + size, 0)
    } catch {
        return 0
    }
}

/** Bytes a video uses on local storage: its `data/vod` directory, `data/json` manifest, and preview GIF (MinIO thumbnails are not counted). */
export async function videoStorageBytes(videoPath: string) {
    const storageKey = videoStorageKey(videoPath)
    if (!storageKey) return 0
    const gif = previewGifFile(storageKey)
    const [vod, manifest, previewGif] = await Promise.all([
        pathBytes(join(process.cwd(), "data", "vod", storageKey)),
        pathBytes(join(process.cwd(), "data", "json", `${storageKey}.json`)),
        gif ? pathBytes(gif) : Promise.resolve(0),
    ])
    return vod + manifest + previewGif
}

/** Measures a video's local bytes and caches them on its row; called once encoding and thumbnailing have finished. */
export async function refreshVideoStorage(videoId: number, videoPath: string) {
    const bytes = await videoStorageBytes(videoPath)
    await db.video.updateMany({ where: { id: videoId }, data: { storageBytes: bytes } })
    return bytes
}

/**
 * Returns each video's cached storage bytes keyed by ID. A video with no cached value yet is measured once and cached, so
 * admin and statistics pages stop walking the disk on every request.
 */
export async function cachedVideoStorageMap(videos: { id: number; path: string; storageBytes: number | null }[]) {
    const entries = await Promise.all(videos.map(async (video) => {
        if (video.storageBytes != null) return [video.id, video.storageBytes] as const
        const bytes = await videoStorageBytes(video.path)
        await db.video.updateMany({
            where: { id: video.id, storageBytes: null },
            data: { storageBytes: bytes },
        })
        return [video.id, bytes] as const
    }))
    return new Map(entries)
}
