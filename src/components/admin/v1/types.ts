import type { FolderVisibility } from "@/lib/folder-visibility"
import type { Role } from "@/lib/permission-map"
import type { VideoVisibility } from "@/lib/video-visibility"
import type { WorkspaceRole } from "@/lib/workspace-roles"

export type AdminVideo = {
    id: number
    publicId: string
    title: string
    description: string | null
    filename: string
    visibility: VideoVisibility
    inFolder: boolean
    isProcessing: boolean
    isReady: boolean
    trashedAt: string | null
    createdAt: string
    folderName: string | null
    ownerName: string | null
    tags: string[]
}

export type AdminFolder = {
    id: number
    publicId: string
    name: string
    path: string
    visibility: FolderVisibility
    memberCount: number
    createdAt: string
    videoCount: number
    ownerName: string | null
    workspaceName: string
}

export type AdminUser = {
    id: string
    name: string | null
    firstName: string | null
    middleName: string | null
    lastName: string | null
    username: string
    dateOfBirth: string | null
    email: string | null
    videoCount: number
    folderCount: number
    emailVerified: boolean
    bannedAt: string | null
    banExpiresAt: string | null
    banReason: string | null
    role: Role
}

export type AdminApiKey = {
    id: string
    name: string
    prefix: string
    useCount: number
    lastUsedAt: string | null
    expiresAt: string | null
    revokedAt: string | null
    ownerName: string | null
}

export type VideoQueueJob = {
    id: number
    publicId: string
    title: string
    filename: string
    ownerName: string | null
    createdAt: string
    state: "running" | "waiting" | "failed"
    position: number | null
    resolution: string | null
    retryable: boolean
}

/** Rows per admin table page; "Load more" fetches the next page. */
export const ADMIN_DIRECTORY_PAGE_SIZE = 50

/** The most rows one bulk action takes: the largest page size an admin table shows. */
export const MAX_BULK_ROWS = 100

/** Admin tables that page through the database with "Load more". */
export type AdminDirectoryKind = "videos" | "folders" | "users" | "trash"

/** Totals for the admin directory, computed in the database. */
export type AdminDirectoryCounts = {
    videos: number
    /** Untrashed videos matching the Videos tab search; equals `videos` when there is no search. */
    videosMatching: number
    publicVideos: number
    notReady: number
    trashed: number
    folders: number
    foldersWorkspace: number
    foldersInvitation: number
    foldersPrivate: number
    users: number
    unverifiedUsers: number
    banned: number
}

/** First page of each admin table, the banned accounts, and totals. */
export type AdminDirectory = {
    videos: AdminVideo[]
    trashed: AdminVideo[]
    folders: AdminFolder[]
    users: AdminUser[]
    bannedUsers: AdminUser[]
    counts: AdminDirectoryCounts
}

export type UsageVideo = {
    id: number
    publicId: string
    title: string
    workspaceName: string
    folderName: string | null
    ownerName: string | null
    viewCount: number
    storageBytes: number
    trashedAt: string | null
    /** ISO upload time. */
    createdAt: string
}

export type UsageFolder = {
    id: number
    publicId: string
    name: string
    workspaceName: string
    ownerName: string | null
    videoCount: number
    storageBytes: number
}

export type UsageAccount = {
    id: string
    name: string | null
    email: string | null
    /** Set on workspace statistics, where accounts are that workspace's members. */
    workspaceRole?: WorkspaceRole
    videoCount: number
    storageBytes: number
}

export type UsageWorkspace = {
    id: string
    name: string
    ownerName: string | null
    memberCount: number
    folderCount: number
    videoCount: number
    viewCount: number
    storageBytes: number
}

export type UsageStatistics = {
    videos: UsageVideo[]
    folders: UsageFolder[]
    accounts: UsageAccount[]
    workspaces: UsageWorkspace[]
    apiKeys: AdminApiKey[]
}

export type StatisticsScope = "personal" | "workspace" | "admin"
