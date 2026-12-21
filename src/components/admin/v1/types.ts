import type { Role } from "@/lib/permission-map"

export type AdminVideo = {
    id: number
    title: string
    description: string | null
    filename: string
    isPublic: boolean
    isProcessing: boolean
    isReady: boolean
    createdAt: string
    folderName: string | null
    ownerName: string | null
}

export type AdminFolder = {
    id: number
    name: string
    path: string
    isPublic: boolean
    createdAt: string
    videoCount: number
    ownerName: string | null
    workspaceName: string
}

export type AdminUser = {
    id: string
    name: string | null
    email: string | null
    videoCount: number
    folderCount: number
    emailVerified: boolean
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
    title: string
    filename: string
    ownerName: string | null
    createdAt: string
    state: "running" | "waiting"
    position: number
    resolution: string | null
}

export type AdminDirectory = {
    videos: AdminVideo[]
    folders: AdminFolder[]
    users: AdminUser[]
}

export type UsageVideo = {
    id: number
    title: string
    folderName: string | null
    ownerName: string | null
    viewCount: number
    storageBytes: number
}

export type UsageFolder = {
    id: number
    name: string
    ownerName: string | null
    videoCount: number
    storageBytes: number
}

export type UsageAccount = {
    id: string
    name: string | null
    email: string | null
    videoCount: number
    storageBytes: number
}

export type UsageStatistics = {
    videos: UsageVideo[]
    folders: UsageFolder[]
    accounts: UsageAccount[]
    apiKeys: AdminApiKey[]
}
