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

export type AdminDirectory = {
    videos: AdminVideo[]
    folders: AdminFolder[]
    users: AdminUser[]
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
