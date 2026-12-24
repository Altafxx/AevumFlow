import type { Readable } from "stream"
import { minioClient } from "@/lib/minio-client"
import { ROUTES } from "@/lib/routes"
import { createLogger } from "@/lib/logger"

const log = createLogger("thumbnail-storage")

/** Returns the private MinIO bucket name for video thumbnails (`MINIO_BUCKET`, defaulting to `"thumbnails"`). */
export function thumbnailBucket() {
    return process.env.MINIO_BUCKET?.trim() || "thumbnails"
}

const state = globalThis as unknown as { thumbnailBucketReady?: Promise<void> }

/**
 * Thumbnails stay private: the app reads them with its credentials and serves them through
 * `/previews/[id]?kind=thumbnail`, which checks who can watch the video. A public read or list
 * policy from an older install is removed when the credentials allow it.
 */
async function prepareThumbnailBucket() {
    const bucket = thumbnailBucket()
    if (!(await minioClient.bucketExists(bucket))) {
        await minioClient.makeBucket(bucket)
        return
    }
    const policy = await minioClient.getBucketPolicy(bucket).catch(() => "")
    if (policy) await minioClient.setBucketPolicy(bucket, "").catch(() => undefined)
}

/** Ensures the private thumbnail bucket exists and has no public policy, caching the setup promise across calls and retrying on failure. */
export async function initializeMinio() {
    state.thumbnailBucketReady ??= prepareThumbnailBucket().catch((error) => {
        state.thumbnailBucketReady = undefined
        log.error("Could not prepare the thumbnail bucket", { err: error })
    })
    await state.thumbnailBucketReady
}

/** The object name for a stored `/thumbnails/<video-uuid>` value, or null when it is not one. */
export function thumbnailObjectName(thumbnail: string | null | undefined) {
    const key = thumbnail?.match(/^\/thumbnails\/([A-Za-z0-9-]+)$/)?.[1]
    return key ? `${key}.webp` : null
}

/** Streams a video's WebP thumbnail from the private MinIO bucket, or returns null when the key is invalid or missing. */
export async function readThumbnail(thumbnail: string | null | undefined): Promise<Readable | null> {
    const objectName = thumbnailObjectName(thumbnail)
    if (!objectName) return null
    return minioClient.getObject(thumbnailBucket(), objectName).catch(() => null)
}

/** Deletes a video's WebP thumbnail from the private MinIO bucket, logging (not throwing) when MinIO is unavailable. */
export async function removeThumbnail(thumbnail: string | null | undefined) {
    const objectName = thumbnailObjectName(thumbnail)
    if (!objectName) return
    await minioClient.removeObject(thumbnailBucket(), objectName).catch((error) => {
        log.warn("Could not remove thumbnail", { objectName, err: error })
    })
}

/** The access-checked URL for a video's thumbnail. `v` changes when the thumbnail does. */
export function videoThumbnailUrl(video: { publicId: string; thumbnail: string | null }) {
    if (!thumbnailObjectName(video.thumbnail)) return null
    return ROUTES.preview(video.publicId, "thumbnail", video.thumbnail ?? undefined)
}
