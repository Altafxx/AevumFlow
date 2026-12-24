import { db } from "@/lib/db-client"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { clampMaxUploadSizeMb, DEFAULT_MAX_UPLOAD_SIZE_MB, isValidMaxUploadSizeMb, MAX_UPLOAD_SIZE_MB_MAX, MAX_UPLOAD_SIZE_MB_MIN } from "@/lib/upload-limit"
import { clampWorkerConcurrency, envWorkerConcurrency, isValidWorkerConcurrency, WORKER_CONCURRENCY_MAX, WORKER_CONCURRENCY_MIN } from "@/lib/worker-concurrency"

export { clampMaxUploadSizeMb, DEFAULT_MAX_UPLOAD_SIZE_MB, isValidMaxUploadSizeMb, MAX_UPLOAD_SIZE_MB_MAX, MAX_UPLOAD_SIZE_MB_MIN }
export { clampWorkerConcurrency, envWorkerConcurrency, isValidWorkerConcurrency, WORKER_CONCURRENCY_MAX, WORKER_CONCURRENCY_MIN }

export type SiteSettings = {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency: number
    thumbnailWorkerConcurrency: number
    maxUploadSizeMb: number
}

const DEFAULT_SETTINGS: SiteSettings = {
    requireEmailVerification: false,
    requireApiKeyForPublic: false,
    requireEmailChangeCode: true,
    requirePasswordChangeCode: true,
    homeHoverPreview: "zoom",
    encodeWorkerConcurrency: 1,
    thumbnailWorkerConcurrency: 1,
    maxUploadSizeMb: DEFAULT_MAX_UPLOAD_SIZE_MB,
}

/**
 * Loads the singleton site settings row (creating it with defaults and env worker concurrency if missing)
 * and clamps numeric limits to valid ranges.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
    const row = await db.siteSettings.findUnique({ where: { id: 1 } })
    if (!row) {
        const created = await db.siteSettings.create({
            data: {
                id: 1,
                ...DEFAULT_SETTINGS,
                encodeWorkerConcurrency: envWorkerConcurrency(process.env.ENCODE_WORKER_CONCURRENCY),
                thumbnailWorkerConcurrency: envWorkerConcurrency(process.env.THUMBNAIL_WORKER_CONCURRENCY),
            },
        })
        return {
            requireEmailVerification: created.requireEmailVerification,
            requireApiKeyForPublic: created.requireApiKeyForPublic,
            requireEmailChangeCode: created.requireEmailChangeCode,
            requirePasswordChangeCode: created.requirePasswordChangeCode,
            homeHoverPreview: "zoom",
            encodeWorkerConcurrency: clampWorkerConcurrency(created.encodeWorkerConcurrency),
            thumbnailWorkerConcurrency: clampWorkerConcurrency(created.thumbnailWorkerConcurrency),
            maxUploadSizeMb: clampMaxUploadSizeMb(created.maxUploadSizeMb),
        }
    }

    return {
        requireEmailVerification: row.requireEmailVerification,
        requireApiKeyForPublic: row.requireApiKeyForPublic,
        requireEmailChangeCode: row.requireEmailChangeCode,
        requirePasswordChangeCode: row.requirePasswordChangeCode,
        homeHoverPreview: isHomeHoverPreview(row.homeHoverPreview) ? row.homeHoverPreview : "zoom",
        encodeWorkerConcurrency: clampWorkerConcurrency(row.encodeWorkerConcurrency),
        thumbnailWorkerConcurrency: clampWorkerConcurrency(row.thumbnailWorkerConcurrency),
        maxUploadSizeMb: clampMaxUploadSizeMb(row.maxUploadSizeMb),
    }
}
