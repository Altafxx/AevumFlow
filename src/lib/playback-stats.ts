import { createHash } from "crypto"
import { db } from "@/lib/db-client"

export const VIEW_WINDOW_MS = 30 * 60 * 1000

/** Whether a request URI (ignoring the query string) targets `master.m3u8`, the only request that counts as a view. */
export function isMasterPlaylist(originalUri: string) {
    const path = originalUri.split("?")[0] ?? originalUri
    return path.endsWith("/master.m3u8")
}

/** Builds the view-dedupe identity: the API key, else the user, else a truncated SHA-256 hash of the IP (never the raw IP). */
export function playbackViewerKey(input: {
    apiKeyId?: string | null
    userId?: string | null
    ip?: string | null
}) {
    if (input.apiKeyId) return `key:${input.apiKeyId}`
    if (input.userId) return `user:${input.userId}`
    const ip = input.ip?.trim() || "unknown"
    return `ip:${createHash("sha256").update(ip).digest("hex").slice(0, 16)}`
}

/**
 * Counts one view per viewer per video per 30 minutes: in a transaction, refreshes the dedupe row and increments the
 * video's `viewCount` (and the API key's `useCount` when present); repeats inside the window are ignored.
 */
export async function recordPlayback(input: {
    videoId: number
    viewerKey: string
    apiKeyId?: string | null
}) {
    const now = new Date()
    await db.$transaction(async (tx) => {
        const existing = await tx.playbackDedupe.findUnique({
            where: {
                videoId_viewerKey: {
                    videoId: input.videoId,
                    viewerKey: input.viewerKey,
                },
            },
        })
        if (existing && now.getTime() - existing.countedAt.getTime() < VIEW_WINDOW_MS) return

        await tx.playbackDedupe.upsert({
            where: {
                videoId_viewerKey: {
                    videoId: input.videoId,
                    viewerKey: input.viewerKey,
                },
            },
            create: {
                videoId: input.videoId,
                viewerKey: input.viewerKey,
                countedAt: now,
            },
            update: { countedAt: now },
        })
        await tx.video.update({
            where: { id: input.videoId },
            data: { viewCount: { increment: 1 } },
        })
        if (input.apiKeyId) {
            await tx.apiKey.update({
                where: { id: input.apiKeyId },
                data: { useCount: { increment: 1 } },
            })
        }
    })
}
