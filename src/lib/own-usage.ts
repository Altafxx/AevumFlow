import type { UsageStatistics } from "@/components/admin/v1/types"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { hasOwnStatistics } from "@/lib/permission-map"
import { videoStorageMap } from "@/lib/storage-usage"

function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

/**
 * Builds personal statistics for the signed-in user: their own videos (including trashed), folders, storage, views, and
 * personal (non-workspace) API keys. Returns null for guests or roles without own statistics.
 */
export async function fetchOwnUsageStatistics(): Promise<UsageStatistics | null> {
    const actor = await getActor()
    if (!actor.id || !hasOwnStatistics(actor.role)) return null

    const [owner, videos, folders, apiKeys] = await Promise.all([
        db.user.findUnique({
            where: { id: actor.id },
            select: { name: true, email: true },
        }),
        db.video.findMany({
            where: { ownerId: actor.id },
            include: { folder: { select: { name: true } }, workspace: { select: { name: true } } },
        }),
        db.folder.findMany({
            where: { ownerId: actor.id },
            include: { workspace: { select: { name: true } } },
        }),
        db.apiKey.findMany({
            where: { userId: actor.id, workspaceId: null },
            select: {
                id: true,
                name: true,
                prefix: true,
                useCount: true,
                lastUsedAt: true,
                expiresAt: true,
                revokedAt: true,
            },
        }),
    ])

    const storage = await videoStorageMap(videos.map((video) => ({ id: video.id, path: video.path })))
    const folderStorage = new Map<number, number>()
    const folderVideoCount = new Map<number, number>()
    for (const video of videos) {
        if (video.folderID == null) continue
        folderStorage.set(video.folderID, (folderStorage.get(video.folderID) ?? 0) + (storage.get(video.id) ?? 0))
        folderVideoCount.set(video.folderID, (folderVideoCount.get(video.folderID) ?? 0) + 1)
    }
    const name = ownerLabel(owner)

    return {
        videos: videos
            .map((video) => ({
                id: video.id,
                publicId: video.publicId,
                title: video.title,
                workspaceName: video.workspace.name,
                folderName: video.folder?.name ?? null,
                ownerName: name,
                viewCount: video.viewCount,
                storageBytes: storage.get(video.id) ?? 0,
                trashedAt: video.trashedAt ? video.trashedAt.toISOString() : null,
                createdAt: video.createdAt.toISOString(),
            }))
            .sort((a, b) => b.viewCount - a.viewCount || b.storageBytes - a.storageBytes),
        folders: folders
            .map((folder) => ({
                id: folder.id,
                publicId: folder.publicId,
                name: folder.name,
                workspaceName: folder.workspace.name,
                ownerName: name,
                videoCount: folderVideoCount.get(folder.id) ?? 0,
                storageBytes: folderStorage.get(folder.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        accounts: [],
        workspaces: [],
        apiKeys: apiKeys
            .map((key) => ({
                id: key.id,
                name: key.name,
                prefix: key.prefix,
                useCount: key.useCount,
                lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
                expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
                revokedAt: key.revokedAt ? key.revokedAt.toISOString() : null,
                ownerName: name,
            }))
            .sort((a, b) => b.useCount - a.useCount),
    }
}
