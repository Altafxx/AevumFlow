import type { Prisma } from "@/generated/prisma/client"
import { roleHasPermission, type Role } from "@/lib/permission-map"

export const VIDEO_VISIBILITIES = ["PUBLIC", "WORKSPACE", "FOLDER", "PRIVATE"] as const
export type VideoVisibility = (typeof VIDEO_VISIBILITIES)[number]

export const DEFAULT_VIDEO_VISIBILITY: VideoVisibility = "WORKSPACE"

export const VIDEO_VISIBILITY_OPTIONS: { value: VideoVisibility; label: string; description: string }[] = [
    { value: "PUBLIC", label: "Public", description: "Everyone, and listed on Explore." },
    { value: "WORKSPACE", label: "Workspace", description: "Members of this workspace." },
    { value: "FOLDER", label: "Folder", description: "Members of this video's folder." },
    { value: "PRIVATE", label: "Private", description: "Only the uploader." },
]

export function isVideoVisibility(value: unknown): value is VideoVisibility {
    return typeof value === "string" && (VIDEO_VISIBILITIES as readonly string[]).includes(value)
}

export function formatVideoVisibility(value: VideoVisibility) {
    return VIDEO_VISIBILITY_OPTIONS.find((option) => option.value === value)?.label ?? value
}

/** FOLDER needs a folder. Returns an error message, or null when the pair is valid. */
export function visibilityError(visibility: unknown, folderId: number | null | undefined) {
    if (!isVideoVisibility(visibility)) return "Choose who can watch this video"
    if (visibility === "FOLDER" && folderId == null) return "Folder visibility needs the video to be in a folder"
    return null
}

/** Public videos have no extra people. The list stays for every other scope. */
export function allowedUsersFor(visibility: VideoVisibility, allowedUsers: readonly string[] | undefined) {
    if (visibility === "PUBLIC") return null
    const unique = [...new Set((allowedUsers ?? []).map((user) => user.trim()).filter(Boolean))]
    return unique.length > 0 ? JSON.stringify(unique) : null
}

export type VisibilityViewer = {
    id: string | null
    role: Role | null
    workspaceIds?: readonly string[]
    folderIds?: readonly number[]
}

/** The Prisma filter for every video `viewer` can watch. It must agree with `canWatchVideo`. */
export function visibleVideoWhere(viewer: VisibilityViewer): Prisma.VideoWhereInput {
    if (!roleHasPermission(viewer.role, "VIDEO_READ")) return { id: { in: [] } }
    if (!viewer.id) return { visibility: "PUBLIC" }
    return {
        OR: [
            { visibility: "PUBLIC" },
            { ownerId: viewer.id },
            { allowedUsers: { contains: JSON.stringify(viewer.id) } },
            { visibility: "WORKSPACE", workspaceId: { in: [...(viewer.workspaceIds ?? [])] } },
            { visibility: "FOLDER", folderID: { in: [...(viewer.folderIds ?? [])] } },
        ],
    }
}
