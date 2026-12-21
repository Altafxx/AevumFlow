import type { Readable } from "stream"
import { minioClient } from "@/lib/minio-client"

export const THUMBNAIL_BUCKET = "thumbnails"

const state = globalThis as unknown as { thumbnailBucketReady?: Promise<void> }

/**
 * Thumbnails stay private: the app reads them with its credentials and serves them through
 * `/previews/[id]?kind=thumbnail`, which checks who can watch the video. A public read or list
 * policy from an older install is removed.
 */
async function prepareThumbnailBucket() {
    if (!(await minioClient.bucketExists(THUMBNAIL_BUCKET))) {
        await minioClient.makeBucket(THUMBNAIL_BUCKET)
        return
    }
    const policy = await minioClient.getBucketPolicy(THUMBNAIL_BUCKET).catch(() => "")
    if (policy) await minioClient.setBucketPolicy(THUMBNAIL_BUCKET, "")
}

export async function initializeMinio() {
    state.thumbnailBucketReady ??= prepareThumbnailBucket().catch((error) => {
        state.thumbnailBucketReady = undefined
        console.error("Could not prepare the thumbnail bucket", error)
    })
    await state.thumbnailBucketReady
}

/** The object name for a stored `/thumbnails/<video-uuid>` value, or null when it is not one. */
export function thumbnailObjectName(thumbnail: string | null | undefined) {
    const key = thumbnail?.match(/^\/thumbnails\/([A-Za-z0-9-]+)$/)?.[1]
    return key ? `${key}.webp` : null
}

export async function readThumbnail(thumbnail: string | null | undefined): Promise<Readable | null> {
    const objectName = thumbnailObjectName(thumbnail)
    if (!objectName) return null
    return minioClient.getObject(THUMBNAIL_BUCKET, objectName).catch(() => null)
}

/** The access-checked URL for a video's thumbnail. `v` changes when the thumbnail does. */
export function videoThumbnailUrl(video: { id: number; thumbnail: string | null }) {
    if (!thumbnailObjectName(video.thumbnail)) return null
    return `/previews/${video.id}?kind=thumbnail&v=${encodeURIComponent(video.thumbnail ?? "")}`
}
