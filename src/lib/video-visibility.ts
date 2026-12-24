import type { Prisma } from "@/generated/prisma/client"
import { VideoVisibility as PrismaVideoVisibility } from "@/generated/prisma/enums"
import { Permission, roleHasPermission, type Role } from "@/lib/permission-map"
import { translateEnglish, type Translate } from "@/lib/i18n/translator"

/** Video scopes, from the Prisma enum. Use `VideoVisibility.PUBLIC` etc. instead of string literals. */
export const VideoVisibility = PrismaVideoVisibility
export type VideoVisibility = (typeof VideoVisibility)[keyof typeof VideoVisibility]

export const VIDEO_VISIBILITIES = [VideoVisibility.PUBLIC, VideoVisibility.WORKSPACE, VideoVisibility.FOLDER, VideoVisibility.PRIVATE] as const

export const DEFAULT_VIDEO_VISIBILITY: VideoVisibility = VideoVisibility.WORKSPACE

export const VIDEO_VISIBILITY_OPTIONS: { value: VideoVisibility; label: string; description: string }[] = [
    { value: VideoVisibility.PUBLIC, label: "Public", description: "Everyone, and listed on Explore." },
    { value: VideoVisibility.WORKSPACE, label: "Workspace", description: "Members of this workspace." },
    { value: VideoVisibility.FOLDER, label: "Folder", description: "Members of this video's folder." },
    { value: VideoVisibility.PRIVATE, label: "Private", description: "Only the uploader." },
]

/** Whether a value is one of the four video scopes (Public, Workspace, Folder, Private). */
export function isVideoVisibility(value: unknown): value is VideoVisibility {
    return typeof value === "string" && (VIDEO_VISIBILITIES as readonly string[]).includes(value)
}

/** Returns the user-facing label for a video scope, falling back to the raw value. */
export function formatVideoVisibility(value: VideoVisibility) {
    return VIDEO_VISIBILITY_OPTIONS.find((option) => option.value === value)?.label ?? value
}

/** FOLDER needs a folder. Returns an error message (via `t`, English by default), or null when the pair is valid. */
export function visibilityError(visibility: unknown, folderId: number | null | undefined, t: Translate = translateEnglish) {
    if (!isVideoVisibility(visibility)) return t("server.video.chooseWhoCanWatch")
    if (visibility === VideoVisibility.FOLDER && folderId == null) return t("server.video.folderScopeNeedsFolder")
    return null
}

/** Only Private videos accept extra allowed user IDs. Returns unique, trimmed user IDs. */
export function allowedUserIdsFor(visibility: VideoVisibility, allowedUsers: readonly string[] | undefined) {
    if (visibility !== VideoVisibility.PRIVATE) return []
    return [...new Set((allowedUsers ?? []).map((user) => user.trim()).filter(Boolean))]
}

export type VisibilityViewer = {
    id: string | null
    role: Role | null
    workspaceIds?: readonly string[]
    folderIds?: readonly number[]
}

/** The Prisma filter for every video `viewer` can watch. It must agree with `canWatchVideo`. */
export function visibleVideoWhere(viewer: VisibilityViewer): Prisma.VideoWhereInput {
    if (!roleHasPermission(viewer.role, Permission.VIDEO_READ)) return { id: { in: [] } }
    if (!viewer.id) return { trashedAt: null, visibility: VideoVisibility.PUBLIC }
    return {
        trashedAt: null,
        OR: [
            { visibility: VideoVisibility.PUBLIC },
            { ownerId: viewer.id },
            { allowedUsers: { some: { userId: viewer.id } } },
            { visibility: VideoVisibility.WORKSPACE, workspaceId: { in: [...(viewer.workspaceIds ?? [])] } },
            { visibility: VideoVisibility.FOLDER, folderID: { in: [...(viewer.folderIds ?? [])] } },
        ],
    }
}
