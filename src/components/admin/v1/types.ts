import type { Role } from "@/lib/permission-map"

export type AdminVideo = {
    id: number
    title: string
    filename: string
    isPublic: boolean
    isProcessing: boolean
    isReady: boolean
    createdAt: string
    folderName: string | null
    ownerName: string | null
    viewCount: number
    storageBytes: number
}

export type AdminFolder = {
    id: number
    name: string
    path: string
    isPublic: boolean
    createdAt: string
    videoCount: number
    ownerName: string | null
    storageBytes: number
}

export type AdminUser = {
    id: string
    name: string | null
    email: string | null
    videoCount: number
    folderCount: number
    emailVerified: boolean
    role: Role
    storageBytes: number
}

export type AdminApiKey = {
    id: string
    name: string
    prefix: string
    useCount: number
    lastUsedAt: string | null
    revokedAt: string | null
    ownerName: string | null
}

export type AdminDirectory = {
    videos: AdminVideo[]
    folders: AdminFolder[]
    users: AdminUser[]
    apiKeys: AdminApiKey[]
}
