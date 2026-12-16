"use server"

import type { AdminDirectory, UsageStatistics } from "@/components/admin/v1/types"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { isStaffRole } from "@/lib/permission-map"
import { videoStorageMap } from "@/lib/storage-usage"
import { redirect } from "next/navigation"

function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

async function requireStaff(from: string) {
    const actor = await getActor()
    if (!actor.id) {
        redirect(`/admin/login?from=${encodeURIComponent(from)}`)
    }
    if (!isStaffRole(actor.role)) {
        redirect("/")
    }
}

export async function fetchAdminDirectory(): Promise<AdminDirectory> {
    await requireStaff("/admin")

    const [videos, folders, users] = await Promise.all([
        db.video.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
            },
        }),
        db.folder.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                owner: { select: { name: true, email: true } },
                _count: { select: { Video: true } },
            },
        }),
        db.user.findMany({
            orderBy: { email: "asc" },
            select: {
                id: true,
                name: true,
                email: true,
                emailVerified: true,
                role: true,
                _count: { select: { videos: true, folders: true } },
            },
        }),
    ])

    return {
        videos: videos.map((video) => ({
            id: video.id,
            title: video.title,
            filename: video.filename,
            isPublic: video.isPublic,
            isProcessing: video.isProcessing,
            isReady: video.isReady,
            createdAt: video.createdAt.toISOString(),
            folderName: video.folder?.name ?? null,
            ownerName: ownerLabel(video.owner),
        })),
        folders: folders.map((folder) => ({
            id: folder.id,
            name: folder.name,
            path: folder.path,
            isPublic: folder.isPublic,
            createdAt: folder.createdAt.toISOString(),
            videoCount: folder._count.Video,
            ownerName: ownerLabel(folder.owner),
        })),
        users: users.map((user) => ({
            id: user.id,
            name: user.name,
            email: user.email,
            videoCount: user._count.videos,
            folderCount: user._count.folders,
            emailVerified: user.emailVerified != null,
            role: user.role,
        })),
    }
}

export async function fetchUsageStatistics(): Promise<UsageStatistics> {
    await requireStaff("/admin/statistics")

    const [videos, folders, users, apiKeys] = await Promise.all([
        db.video.findMany({
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
            },
        }),
        db.folder.findMany({
            include: {
                owner: { select: { name: true, email: true } },
                _count: { select: { Video: true } },
            },
        }),
        db.user.findMany({
            select: {
                id: true,
                name: true,
                email: true,
                _count: { select: { videos: true } },
            },
        }),
        db.apiKey.findMany({
            select: {
                id: true,
                name: true,
                prefix: true,
                useCount: true,
                lastUsedAt: true,
                revokedAt: true,
                user: { select: { name: true, email: true } },
            },
        }),
    ])

    const storage = await videoStorageMap(videos.map((video) => ({ id: video.id, path: video.path })))
    const folderStorage = new Map<number, number>()
    const userStorage = new Map<string, number>()
    for (const video of videos) {
        const bytes = storage.get(video.id) ?? 0
        if (video.folderID != null) {
            folderStorage.set(video.folderID, (folderStorage.get(video.folderID) ?? 0) + bytes)
        }
        if (video.ownerId) {
            userStorage.set(video.ownerId, (userStorage.get(video.ownerId) ?? 0) + bytes)
        }
    }

    return {
        videos: videos
            .map((video) => ({
                id: video.id,
                title: video.title,
                folderName: video.folder?.name ?? null,
                ownerName: ownerLabel(video.owner),
                viewCount: video.viewCount,
                storageBytes: storage.get(video.id) ?? 0,
            }))
            .sort((a, b) => b.viewCount - a.viewCount || b.storageBytes - a.storageBytes),
        folders: folders
            .map((folder) => ({
                id: folder.id,
                name: folder.name,
                ownerName: ownerLabel(folder.owner),
                videoCount: folder._count.Video,
                storageBytes: folderStorage.get(folder.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        accounts: users
            .map((user) => ({
                id: user.id,
                name: user.name,
                email: user.email,
                videoCount: user._count.videos,
                storageBytes: userStorage.get(user.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        apiKeys: apiKeys
            .map((key) => ({
                id: key.id,
                name: key.name,
                prefix: key.prefix,
                useCount: key.useCount,
                lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
                revokedAt: key.revokedAt ? key.revokedAt.toISOString() : null,
                ownerName: ownerLabel(key.user),
            }))
            .sort((a, b) => b.useCount - a.useCount),
    }
}
