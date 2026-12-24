import { Permission, isRole, roleHasPermission, type Role } from "@/lib/permission-map"
import { VideoVisibility, type VisibilityViewer } from "@/lib/video-visibility"

export type WatchViewer = VisibilityViewer

export type WatchTarget = {
    visibility: VideoVisibility
    ownerId: string | null
    allowedUsers: readonly { userId: string }[]
    workspaceId: string
    folderID: number | null
    trashedAt?: Date | null
}

/** Narrows a raw site role string to a `Role`, or null when missing or unrecognized (treated as no watch permission). */
export function watchRole(role: string | null | undefined): Role | null {
    return role && isRole(role) ? role : null
}

/**
 * Public is everyone. Otherwise the uploader and the video's allowed list can watch, plus the
 * workspace's members for WORKSPACE and the folder's members for FOLDER. Staff and workspace
 * owners do not bypass this. `visibleVideoWhere` is the query form of this rule.
 */
export function canWatchVideo(viewer: WatchViewer, video: WatchTarget) {
    if (video.trashedAt) return false
    if (!roleHasPermission(viewer.role, Permission.VIDEO_READ)) return false
    if (video.visibility === VideoVisibility.PUBLIC) return true
    if (!viewer.id) return false
    if (video.ownerId === viewer.id) return true
    if (video.allowedUsers.some((allowed) => allowed.userId === viewer.id)) return true
    if (video.visibility === VideoVisibility.WORKSPACE) return viewer.workspaceIds?.includes(video.workspaceId) ?? false
    if (video.visibility === VideoVisibility.FOLDER) return video.folderID != null && (viewer.folderIds?.includes(video.folderID) ?? false)
    return false
}
