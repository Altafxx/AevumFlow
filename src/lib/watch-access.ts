import { Permission, isRole, roleHasPermission, type Role } from "@/lib/permission-map"
import { VideoVisibility, type VisibilityViewer } from "@/lib/video-visibility"

export type WatchViewer = VisibilityViewer

export type WatchTarget = {
    visibility: VideoVisibility
    ownerId: string | null
    allowedUsers: string | null
    workspaceId: string
    folderID: number | null
}

export function watchRole(role: string | null | undefined): Role | null {
    return role && isRole(role) ? role : null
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

/**
 * Public is everyone. Otherwise the uploader and the video's allowed list can watch, plus the
 * workspace's members for WORKSPACE and the folder's members for FOLDER. Staff and workspace
 * owners do not bypass this. `visibleVideoWhere` is the query form of this rule.
 */
export function canWatchVideo(viewer: WatchViewer, video: WatchTarget) {
    if (!roleHasPermission(viewer.role, Permission.VIDEO_READ)) return false
    if (video.visibility === VideoVisibility.PUBLIC) return true
    if (!viewer.id) return false
    if (video.ownerId === viewer.id) return true
    if (listed(video.allowedUsers, viewer.id)) return true
    if (video.visibility === VideoVisibility.WORKSPACE) return viewer.workspaceIds?.includes(video.workspaceId) ?? false
    if (video.visibility === VideoVisibility.FOLDER) return video.folderID != null && (viewer.folderIds?.includes(video.folderID) ?? false)
    return false
}
