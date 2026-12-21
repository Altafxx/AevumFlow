"use server"

import { readdir, readFile, rename, stat, writeFile } from "fs/promises"
import { join } from "path"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import type { AdminDirectory, UsageStatistics, VideoQueueJob } from "@/components/admin/v1/types"
import { readVideoQueueActivity } from "@/lib/video-queue"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { isStaffRole, isSuperAdminRole, type Role } from "@/lib/permission-map"
import { deleteFolderAndReleaseVideos, removeStoredVideo } from "@/lib/folder-release"
import { changeUserRole, parseRole } from "@/lib/role-change"
import { uniqueFolderPath } from "@/lib/workspace"
import { videoStorageMap } from "@/lib/storage-usage"
import { accountProfileSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { adminVideoSchema } from "@/lib/schemas/video"

function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

async function requireStaff(from: string) {
    const actor = await getActor()
    if (!actor.id) {
        redirect(`/admin/login?from=${encodeURIComponent(from)}`)
    }
    if (!isStaffRole(actor.role)) {
        redirect("/explore")
    }
    return { id: actor.id, role: actor.role }
}

async function requireSuperAdmin() {
    const actor = await getActor()
    if (!actor.id || !isSuperAdminRole(actor.role)) return null
    return { id: actor.id, role: actor.role }
}

export async function fetchAdminDirectory(): Promise<{ directory: AdminDirectory; actorRole: Role }> {
    const actor = await requireStaff("/admin")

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
                workspace: { select: { name: true } },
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
        actorRole: actor.role,
        directory: {
        videos: videos.map((video) => ({
            id: video.id,
            title: video.title,
            description: video.description,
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
            workspaceName: folder.workspace.name,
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
        },
    }
}

export async function fetchVideoQueue(): Promise<VideoQueueJob[]> {
    await requireStaff("/admin")
    const { currentId, stage } = readVideoQueueActivity()
    const videos = await db.video.findMany({
        where: { isProcessing: true },
        orderBy: { createdAt: "asc" },
        select: {
            id: true,
            title: true,
            filename: true,
            createdAt: true,
            owner: { select: { name: true, email: true } },
        },
    })

    return videos.map((video, index) => ({
        id: video.id,
        title: video.title,
        filename: video.filename,
        ownerName: ownerLabel(video.owner),
        createdAt: video.createdAt.toISOString(),
        state: video.id === currentId ? "running" : "waiting",
        position: index + 1,
        resolution: video.id === currentId ? stage : null,
    }))
}

export async function fetchUsageStatistics(): Promise<{ stats: UsageStatistics; actorRole: Role }> {
    const actor = await requireStaff("/admin/statistics")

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
                expiresAt: true,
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

    const stats = {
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
                expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
                revokedAt: key.revokedAt ? key.revokedAt.toISOString() : null,
                ownerName: ownerLabel(key.user),
            }))
            .sort((a, b) => b.useCount - a.useCount),
    }

    return { actorRole: actor.role, stats }
}

function folderSlug(name: string) {
    const slug = name.trim().replaceAll(" ", "-").toLowerCase()
    if (!slug || slug.length > 80 || /[^a-z0-9-]/.test(slug) || slug.startsWith("-") || slug.endsWith("-")) {
        return null
    }
    return slug
}

async function pathExists(path: string) {
    try {
        await stat(path)
        return true
    } catch {
        return false
    }
}

async function moveFolderDir(from: string, to: string) {
    if (!(await pathExists(from))) return "missing" as const
    if (await pathExists(to)) return "taken" as const
    await rename(from, to)
    return "moved" as const
}

async function rewriteManifests(directory: string, oldSlug: string, newSlug: string) {
    let names: string[]
    try {
        names = await readdir(directory)
    } catch {
        return
    }
    for (const name of names) {
        if (!name.endsWith(".json")) continue
        const file = join(directory, name)
        const text = await readFile(file, "utf8")
        const next = text.split(`/${oldSlug}/`).join(`/${newSlug}/`)
        if (next !== text) await writeFile(file, next)
    }
}

export async function updateUserRole(userId: string, role: string) {
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: "Permission denied" }
    const nextRole = parseRole(role)
    if (!nextRole) return { error: "Unknown role" }

    const result = await changeUserRole({ actorId: actor.id, userId, nextRole })
    if ("ok" in result) revalidatePath("/admin")
    return result
}

export async function updateUserProfile(userId: string, name: string, email: string) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can change account details" }

    const parsed = accountProfileSchema.safeParse({ name, email })
    if (!parsed.success) return { error: zodError(parsed.error) }
    const nextName = parsed.data.name
    const nextEmail = parsed.data.email

    try {
        await db.user.update({
            where: { id: userId },
            data: { name: nextName, email: nextEmail },
        })
    } catch (error) {
        console.error("Could not update account", error)
        return { error: "That email is already used, or the account was not found" }
    }

    revalidatePath("/admin")
    revalidatePath("/admin/statistics")
    return { ok: true as const }
}

export async function updateAdminVideo(videoId: number, title: string, description: string, isPublic: boolean) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can change videos" }

    const parsed = adminVideoSchema.safeParse({ title, description, isPublic })
    if (!parsed.success) return { error: zodError(parsed.error) }
    const nextTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const video = await db.video.findUnique({ where: { id: videoId }, select: { id: true } })
    if (!video) return { error: "Video not found" }

    await db.video.update({
        where: { id: videoId },
        data: {
            title: nextTitle,
            description: nextDescription ? nextDescription : null,
            isPublic: parsed.data.isPublic,
        },
    })

    revalidatePath("/admin")
    revalidatePath("/explore")
    revalidatePath(`/${videoId}`)
    return { ok: true as const }
}

export async function updateAdminFolder(folderId: number, name: string, isPublic: boolean) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can change folders" }

    const nextName = name.trim()
    const nextSlug = folderSlug(nextName)
    if (!nextName || !nextSlug) {
        return { error: "Use a folder name of letters, numbers, and spaces" }
    }

    const folder = await db.folder.findUnique({ where: { id: folderId } })
    if (!folder) return { error: "Folder not found" }

    const clash = await db.folder.findFirst({
        where: { id: { not: folderId }, workspaceId: folder.workspaceId, name: nextName },
        select: { id: true },
    })
    if (clash) return { error: "A folder with that name already exists in its workspace" }

    const nextPath = await uniqueFolderPath(nextSlug, folderId)
    if (!nextPath) return { error: "Could not find a free folder path" }
    const storageSlug = nextPath.replace(/^\//, "")
    const oldSlug = folder.path.replace(/^\//, "")
    const pathChanged = nextPath !== folder.path
    if (pathChanged && (oldSlug.length === 0 || oldSlug.includes("/") || oldSlug.includes(".."))) {
        return { error: "This folder path cannot be renamed" }
    }

    const vodFrom = join(process.cwd(), "data", "vod", oldSlug)
    const vodTo = join(process.cwd(), "data", "vod", storageSlug)
    const jsonFrom = join(process.cwd(), "data", "json", oldSlug)
    const jsonTo = join(process.cwd(), "data", "json", storageSlug)
    let movedVod = false
    let movedJson = false

    if (pathChanged) {
        const vod = await moveFolderDir(vodFrom, vodTo)
        if (vod === "taken") return { error: "A folder path already exists on disk" }
        movedVod = vod === "moved"
        const json = await moveFolderDir(jsonFrom, jsonTo).catch(async (error) => {
            if (movedVod) await rename(vodTo, vodFrom).catch(() => undefined)
            throw error
        })
        if (json === "taken") {
            if (movedVod) await rename(vodTo, vodFrom).catch(() => undefined)
            return { error: "A folder path already exists on disk" }
        }
        movedJson = json === "moved"
        try {
            await rewriteManifests(movedJson ? jsonTo : jsonFrom, oldSlug, storageSlug)
        } catch (error) {
            if (movedVod) await rename(vodTo, vodFrom).catch(() => undefined)
            if (movedJson) await rename(jsonTo, jsonFrom).catch(() => undefined)
            console.error("Could not rewrite folder manifests", error)
            return { error: "Could not update the folder files" }
        }
    }

    try {
        await db.$transaction(async (tx) => {
            if (pathChanged) {
                const videos = await tx.video.findMany({
                    where: { folderID: folderId },
                    select: { id: true, path: true },
                })
                for (const video of videos) {
                    await tx.video.update({
                        where: { id: video.id },
                        data: { path: video.path.split(`/video/${oldSlug}/`).join(`/video/${storageSlug}/`) },
                    })
                }
            }
            await tx.folder.update({
                where: { id: folderId },
                data: { name: nextName, path: nextPath, isPublic },
            })
        })
    } catch (error) {
        if (movedVod) await rename(vodTo, vodFrom).catch(() => undefined)
        if (movedJson) await rename(jsonTo, jsonFrom).catch(() => undefined)
        if (movedJson) await rewriteManifests(jsonFrom, storageSlug, oldSlug).catch(() => undefined)
        console.error("Could not update folder", error)
        return { error: "Could not update the folder" }
    }

    revalidatePath("/admin")
    revalidatePath("/folders")
    revalidatePath("/explore")
    return { ok: true as const }
}

export async function deleteAdminVideo(videoId: number) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can delete videos" }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: "Video not found" }

    await db.videoVersion.deleteMany({ where: { videoId } })
    await db.video.delete({ where: { id: videoId } })
    await removeStoredVideo(video.path)

    revalidatePath("/admin")
    revalidatePath("/admin/statistics")
    revalidatePath("/explore")
    revalidatePath("/folders")
    revalidatePath(`/${videoId}`)
    return { ok: true as const }
}

export async function deleteAdminFolder(folderId: number) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can delete folders" }

    const released = await deleteFolderAndReleaseVideos(folderId)
    if ("error" in released) return released

    revalidatePath("/admin")
    revalidatePath("/admin/statistics")
    revalidatePath("/folders")
    revalidatePath("/explore")
    for (const videoId of released.videoIds) revalidatePath(`/${videoId}`)
    return { ok: true as const }
}

export async function disableApiKey(id: string) {
    const actor = await requireSuperAdmin()
    if (!actor) return { error: "Only the super admin can disable API keys" }

    const result = await db.apiKey.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (result.count === 0) return { error: "That API key is already disabled" }

    revalidatePath("/admin/statistics")
    revalidatePath("/api-keys")
    return { ok: true as const }
}
