import type { UsageStatistics, UsageVideo } from "./types"

export type UsageSummary = {
    views: number
    storage: number
    trashedBytes: number
    activeVideos: UsageVideo[]
    uses: number
    uploadTimes: string[]
}

/** Totals views, storage (including trash), trashed storage, and API key uses, and lists non-trashed videos and upload times. */
export function summarizeUsage(stats: Pick<UsageStatistics, "videos" | "apiKeys">): UsageSummary {
    return {
        views: stats.videos.reduce((total, video) => total + video.viewCount, 0),
        storage: stats.videos.reduce((total, video) => total + video.storageBytes, 0),
        trashedBytes: stats.videos.reduce((total, video) => total + (video.trashedAt ? video.storageBytes : 0), 0),
        activeVideos: stats.videos.filter((video) => !video.trashedAt),
        uses: stats.apiKeys.reduce((total, key) => total + key.useCount, 0),
        uploadTimes: stats.videos.map((video) => video.createdAt),
    }
}
