import { createHash } from "crypto"
import { db } from "@/lib/db-client"

const VIEW_WINDOW_MS = 30 * 60 * 1000

export function isMasterPlaylist(originalUri: string) {
    const path = originalUri.split("?")[0] ?? originalUri
    return path.endsWith("/master.m3u8")
}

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
