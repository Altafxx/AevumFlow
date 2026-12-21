import { isRole, roleHasPermission, type Role } from "@/lib/permission-map"

export type WatchViewer = {
    id: string | null
    role: Role
    workspaceIds?: readonly string[]
}

export type WatchTarget = {
    isPublic: boolean
    ownerId: string | null
    allowedUsers: string | null
    workspaceId: string
    folder: {
        isPublic: boolean
        ownerId: string | null
        allowedUsers: string | null
    } | null
}

export function watchRole(role: string | null | undefined): Role {
    return role && isRole(role) ? role : "GUEST"
}

function listed(raw: string | null, userId: string) {
    if (!raw) return false
    try {
        const parsed = JSON.parse(raw) as unknown
        return Array.isArray(parsed) && parsed.includes(userId)
    } catch {
        return false
    }
}

export function canWatchVideo(viewer: WatchViewer, video: WatchTarget) {
    if (!roleHasPermission(viewer.role, "VIDEO_READ")) return false
    if (video.isPublic && (!video.folder || video.folder.isPublic)) return true
    if (!viewer.id) return false
    if (viewer.workspaceIds?.includes(video.workspaceId)) return true

    if (video.isPublic && video.folder) {
        return video.folder.ownerId === viewer.id || listed(video.folder.allowedUsers, viewer.id)
    }

    if (video.ownerId === viewer.id) return true
    if (listed(video.allowedUsers, viewer.id)) return true
    if (!video.folder) return false
    return video.folder.ownerId === viewer.id || listed(video.folder.allowedUsers, viewer.id)
}
