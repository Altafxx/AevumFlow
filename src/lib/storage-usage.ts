import { readdir, stat } from "fs/promises"
import { join } from "path"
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

/** Measures local storage for many videos in parallel, keyed by video ID. */
export async function videoStorageMap(videos: { id: number; path: string }[]) {
    const entries = await Promise.all(videos.map(async (video) => {
        return [video.id, await videoStorageBytes(video.path)] as const
    }))
    return new Map(entries)
}
