import type { UsageStatistics } from "@/components/admin/v1/types"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { videoStorageMap } from "@/lib/storage-usage"
import { getWorkspaceContext } from "@/lib/workspace"
import { workspaceRoleHas } from "@/lib/workspace-roles"

function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

/** Every video and folder in the current workspace, for its Owner and Admins. */
export async function fetchWorkspaceUsageStatistics(): Promise<{ workspaceName: string; stats: UsageStatistics } | null> {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !workspaceRoleHas(context.current.role, "STATISTICS_VIEW")) return null
    const workspace = context.current

    const [videos, folders, members] = await Promise.all([
        db.video.findMany({
            where: { workspaceId: workspace.id },
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
            },
        }),
        db.folder.findMany({
            where: { workspaceId: workspace.id },
            include: {
                owner: { select: { name: true, email: true } },
                _count: { select: { Video: true } },
            },
        }),
        db.workspaceMember.findMany({
            where: { workspaceId: workspace.id },
            select: { role: true, user: { select: { id: true, name: true, email: true } } },
        }),
    ])

    const storage = await videoStorageMap(videos.map((video) => ({ id: video.id, path: video.path })))
    const folderStorage = new Map<number, number>()
    const memberStorage = new Map<string, number>()
    const memberVideos = new Map<string, number>()
    for (const video of videos) {
        const bytes = storage.get(video.id) ?? 0
        if (video.folderID != null) {
            folderStorage.set(video.folderID, (folderStorage.get(video.folderID) ?? 0) + bytes)
        }
        if (video.ownerId) {
            memberStorage.set(video.ownerId, (memberStorage.get(video.ownerId) ?? 0) + bytes)
            memberVideos.set(video.ownerId, (memberVideos.get(video.ownerId) ?? 0) + 1)
        }
    }

    return {
        workspaceName: workspace.name,
        stats: {
            videos: videos
                .map((video) => ({
                    id: video.id,
                    publicId: video.publicId,
                    title: video.title,
                    workspaceName: workspace.name,
                    folderName: video.folder?.name ?? null,
                    ownerName: ownerLabel(video.owner),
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
                    workspaceName: workspace.name,
                    ownerName: ownerLabel(folder.owner),
                    videoCount: folder._count.Video,
                    storageBytes: folderStorage.get(folder.id) ?? 0,
                }))
                .sort((a, b) => b.storageBytes - a.storageBytes),
            accounts: members
                .map((member) => ({
                    id: member.user.id,
                    name: member.user.name,
                    email: member.user.email,
                    workspaceRole: member.role,
                    videoCount: memberVideos.get(member.user.id) ?? 0,
                    storageBytes: memberStorage.get(member.user.id) ?? 0,
                }))
                .sort((a, b) => b.storageBytes - a.storageBytes),
            workspaces: [],
            apiKeys: [],
        },
    }
}
