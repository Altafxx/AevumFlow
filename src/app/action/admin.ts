"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import type { AdminDirectory, UsageStatistics, VideoQueueJob } from "@/components/admin/v1/types"
import { readVideoQueueActivity } from "@/lib/video-queue"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:admin")
import { canBanUser, isStaffRole, isSuperAdminRole, type Role } from "@/lib/permission-map"
import { deleteFolderAndReleaseVideos } from "@/lib/folder-release"
import { purgeExpiredTrashedVideos, purgeVideoPermanently } from "@/lib/trash"
import { changeUserRole, parseRole } from "@/lib/role-change"
import { videoStorageMap } from "@/lib/storage-usage"
import { emailSchema, fullNameFromParts, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { adminVideoSchema } from "@/lib/schemas/video"
import { isPrismaError } from "@/lib/prisma-errors"
import { isUserBanned, parseBanDuration } from "@/lib/user-ban"
import { collectVideoTags } from "@/lib/video-tags"
import { syncVideoTags } from "@/lib/video-tags-db"
import { visibilityError, VideoVisibility } from "@/lib/video-visibility"

function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

/** Ensures the caller is signed in as staff, redirecting unauthenticated users to admin login and non-staff users to `/home`. */
async function requireStaff(from: string) {
    const actor = await getActor()
    if (!actor.id) {
        redirect(ROUTES.adminLoginFrom(from))
    }
    if (!isStaffRole(actor.role)) {
        redirect(ROUTES.home)
    }
    return { id: actor.id, role: actor.role }
}

async function requireSuperAdmin() {
    const actor = await getActor()
    if (!actor.id || !isSuperAdminRole(actor.role)) return null
    return { id: actor.id, role: actor.role }
}

/** Purges expired trash and returns all videos, folders, and users for the staff-only `/admin` directory. */
export async function fetchAdminDirectory(): Promise<{ directory: AdminDirectory; actorRole: Role }> {
    const actor = await requireStaff(ROUTES.admin)
    await purgeExpiredTrashedVideos()

    const [videos, folders, users] = await Promise.all([
        db.video.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
                tags: {
                    include: { tag: { select: { name: true } } },
                    orderBy: { tag: { name: "asc" } },
                },
            },
        }),
        db.folder.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                owner: { select: { name: true, email: true } },
                workspace: { select: { name: true } },
                _count: { select: { Video: true, members: true } },
            },
        }),
        db.user.findMany({
            orderBy: { email: "asc" },
            select: {
                id: true,
                name: true,
                firstName: true,
                middleName: true,
                lastName: true,
                username: true,
                dateOfBirth: true,
                email: true,
                emailVerified: true,
                bannedAt: true,
                banExpiresAt: true,
                banReason: true,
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
            publicId: video.publicId,
            title: video.title,
            description: video.description,
            filename: video.filename,
            visibility: video.visibility,
            inFolder: video.folderID != null,
            isProcessing: video.isProcessing,
            isReady: video.isReady,
            trashedAt: video.trashedAt ? video.trashedAt.toISOString() : null,
            createdAt: video.createdAt.toISOString(),
            folderName: video.folder?.name ?? null,
            ownerName: ownerLabel(video.owner),
            tags: video.tags.map((entry) => entry.tag.name),
        })),
        folders: folders.map((folder) => ({
            id: folder.id,
            publicId: folder.publicId,
            name: folder.name,
            path: folder.path,
            visibility: folder.visibility,
            memberCount: folder._count.members,
            createdAt: folder.createdAt.toISOString(),
            videoCount: folder._count.Video,
            ownerName: ownerLabel(folder.owner),
            workspaceName: folder.workspace.name,
        })),
        users: users.map((user) => {
            const activeBan = isUserBanned(user)
            return {
                id: user.id,
                name: user.name,
                firstName: user.firstName,
                middleName: user.middleName,
                lastName: user.lastName,
                username: user.username,
                dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
                email: user.email,
                videoCount: user._count.videos,
                folderCount: user._count.folders,
                emailVerified: user.emailVerified != null,
                bannedAt: activeBan && user.bannedAt ? user.bannedAt.toISOString() : null,
                banExpiresAt: activeBan && user.banExpiresAt ? user.banExpiresAt.toISOString() : null,
                banReason: activeBan ? user.banReason : null,
                role: user.role,
            }
        }),
        },
    }
}

/** Lists currently processing videos merged with live worker queue state and stage for the staff-only `/admin/queue` tab. */
export async function fetchVideoQueue(): Promise<VideoQueueJob[]> {
    await requireStaff(ROUTES.admin)
    const activity = await readVideoQueueActivity()
    const { currentId, stage, activeByVideoId } = activity
    const videos = await db.video.findMany({
        where: { isProcessing: true },
        orderBy: { createdAt: "asc" },
        select: {
            id: true,
            publicId: true,
            title: true,
            filename: true,
            createdAt: true,
            owner: { select: { name: true, email: true } },
        },
    })

    return videos.map((video, index) => {
        const active = activeByVideoId ? activeByVideoId.has(video.id) : video.id === currentId
        const activeStage = activeByVideoId ? (activeByVideoId.get(video.id) ?? null) : (video.id === currentId ? stage : null)
        return {
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            filename: video.filename,
            ownerName: ownerLabel(video.owner),
            createdAt: video.createdAt.toISOString(),
            state: active ? "running" : "waiting",
            position: index + 1,
            resolution: active ? activeStage : null,
        }
    })
}

/** Aggregates site-wide video, folder, workspace, account, and API key storage and usage metrics for staff at `/admin/statistics`. */
export async function fetchUsageStatistics(): Promise<{ stats: UsageStatistics; actorRole: Role }> {
    const actor = await requireStaff(ROUTES.adminStatistics)
    const { t } = await getServerTranslations()

    const [videos, folders, users, workspaces, apiKeys] = await Promise.all([
        db.video.findMany({
            include: {
                folder: { select: { name: true } },
                workspace: { select: { name: true } },
                owner: { select: { name: true, email: true } },
            },
        }),
        db.folder.findMany({
            include: {
                workspace: { select: { name: true } },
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
        db.workspace.findMany({
            include: {
                owner: { select: { name: true, email: true } },
                _count: { select: { members: true, folders: true, videos: true } },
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
                workspace: { select: { name: true } },
            },
        }),
    ])

    const storage = await videoStorageMap(videos.map((video) => ({ id: video.id, path: video.path })))
    const folderStorage = new Map<number, number>()
    const userStorage = new Map<string, number>()
    const workspaceStorage = new Map<string, number>()
    const workspaceViews = new Map<string, number>()
    for (const video of videos) {
        const bytes = storage.get(video.id) ?? 0
        if (video.folderID != null) {
            folderStorage.set(video.folderID, (folderStorage.get(video.folderID) ?? 0) + bytes)
        }
        if (video.ownerId) {
            userStorage.set(video.ownerId, (userStorage.get(video.ownerId) ?? 0) + bytes)
        }
        workspaceStorage.set(video.workspaceId, (workspaceStorage.get(video.workspaceId) ?? 0) + bytes)
        workspaceViews.set(video.workspaceId, (workspaceViews.get(video.workspaceId) ?? 0) + video.viewCount)
    }

    const stats = {
        videos: videos
            .map((video) => ({
                id: video.id,
                publicId: video.publicId,
                title: video.title,
                workspaceName: video.workspace.name,
                folderName: video.folder?.name ?? null,
                ownerName: ownerLabel(video.owner),
                viewCount: video.viewCount,
                storageBytes: storage.get(video.id) ?? 0,
                trashedAt: video.trashedAt ? video.trashedAt.toISOString() : null,
                createdAt: video.createdAt.toISOString(),
            }))
            .sort((a, b) => b.viewCount - a.viewCount || b.storageBytes - a.storageBytes),
        folders: folders
            .map((folder) => ({
                id: folder.id,
                publicId: folder.publicId,
                name: folder.name,
                workspaceName: folder.workspace.name,
                ownerName: ownerLabel(folder.owner),
                videoCount: folder._count.Video,
                storageBytes: folderStorage.get(folder.id) ?? 0,
            }))
            .sort((a, b) => b.storageBytes - a.storageBytes),
        workspaces: workspaces
            .map((workspace) => ({
                id: workspace.id,
                name: workspace.name,
                ownerName: ownerLabel(workspace.owner),
                memberCount: workspace._count.members,
                folderCount: workspace._count.folders,
                videoCount: workspace._count.videos,
                viewCount: workspaceViews.get(workspace.id) ?? 0,
                storageBytes: workspaceStorage.get(workspace.id) ?? 0,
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
                ownerName: key.workspace ? t("server.admin.workspaceKeyOwner", { name: key.workspace.name }) : ownerLabel(key.user),
            }))
            .sort((a, b) => b.useCount - a.useCount),
    }

    return { actorRole: actor.role, stats }
}

/** Changes a user's site role within the staff actor's role ceiling and revalidates `/admin`. */
export async function updateUserRole(userId: string, role: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }
    const nextRole = parseRole(role)
    if (!nextRole) return { error: t("server.admin.unknownRole") }

    const result = await changeUserRole({ actorId: actor.id, userId, nextRole })
    if ("ok" in result) revalidatePath(ROUTES.admin)
    return result
}

/** Updates a user's name parts and email address (super admin only) and revalidates admin pages. */
export async function updateUserProfile(
    userId: string,
    input: { firstName: string; middleName?: string; lastName: string; email: string },
) {
    const { t, locale } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminAccounts") }

    const details = userProfileDetailsSchema.pick({ firstName: true, middleName: true, lastName: true }).safeParse(input)
    if (!details.success) return { error: zodError(details.error, locale) }
    const email = emailSchema.safeParse(input.email)
    if (!email.success) return { error: zodError(email.error, locale) }
    const { firstName, middleName, lastName } = details.data

    try {
        await db.user.update({
            where: { id: userId },
            data: {
                firstName,
                middleName: middleName || null,
                lastName,
                name: fullNameFromParts({ firstName, middleName, lastName }),
                email: email.data,
            },
        })
    } catch (error) {
        log.error("Could not update account", { err: error })
        return { error: t("server.admin.emailUsedOrMissing") }
    }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    return { ok: true as const }
}

/** Updates a video's title, description, visibility scope, and `#tags` (super admin only), clearing Private allowed users when switching away from Private, and revalidates affected pages. */
export async function updateAdminVideo(videoId: number, title: string, description: string, visibility: VideoVisibility, tags?: string) {
    const { t, locale } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminVideos") }

    const parsed = adminVideoSchema.safeParse({ title, description, visibility, tags })
    if (!parsed.success) return { error: zodError(parsed.error, locale) }
    const nextTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const video = await db.video.findUnique({ where: { id: videoId }, select: { id: true, publicId: true, folderID: true } })
    if (!video) return { error: t("server.common.videoNotFound") }
    const invalid = visibilityError(parsed.data.visibility, video.folderID, t)
    if (invalid) return { error: invalid }

    try {
        await db.video.update({
            where: { id: videoId },
            data: {
                title: nextTitle,
                description: nextDescription ? nextDescription : null,
                visibility: parsed.data.visibility,
                ...(parsed.data.visibility !== VideoVisibility.PRIVATE ? { allowedUsers: { deleteMany: {} } } : {}),
            },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    if (tags !== undefined) {
        await syncVideoTags(videoId, collectVideoTags(tags, nextDescription))
    }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Renames a folder while enforcing per-workspace name uniqueness (super admin only) and revalidates admin, folder, and home pages. */
export async function updateAdminFolder(folderId: number, name: string) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminFolders") }

    const nextName = name.trim()
    if (!nextName || nextName.length > 80) {
        return { error: t("server.admin.folderNameLength") }
    }

    const folder = await db.folder.findUnique({ where: { id: folderId } })
    if (!folder) return { error: t("server.common.folderNotFound") }

    const clash = await db.folder.findFirst({
        where: { id: { not: folderId }, workspaceId: folder.workspaceId, name: nextName },
        select: { id: true },
    })
    if (clash) return { error: t("server.admin.folderNameTaken") }

    try {
        await db.folder.update({
            where: { id: folderId },
            data: { name: nextName },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.folderNotFound") }
        log.error("Could not update folder", { err: error })
        return { error: t("server.admin.folderUpdateFailed") }
    }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(folder.publicId))
    revalidatePath(ROUTES.home)
    return { ok: true as const }
}

/** Moves a non-processing video to Trash (`trashedAt` set, super admin only) and revalidates admin and video pages. */
export async function deleteAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (video.isProcessing) return { error: t("server.common.waitForProcessing") }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: new Date() },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Restores a trashed video (`trashedAt` cleared, super admin only) and revalidates admin and video pages. */
export async function restoreAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminRestoreVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (!video.trashedAt) return { error: t("server.common.videoNotInTrash") }

    try {
        await db.video.update({
            where: { id: videoId },
            data: { trashedAt: null },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return { error: t("server.common.videoNotFound") }
        throw error
    }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Permanently deletes a trashed, non-processing video's DB records and stored files (super admin only) and revalidates admin and video pages. */
export async function permanentlyDeleteAdminVideo(videoId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }

    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video) return { error: t("server.common.videoNotFound") }
    if (!video.trashedAt) return { error: t("server.common.moveToTrashFirst") }
    if (video.isProcessing) return { error: t("server.common.waitForProcessing") }

    const removed = await purgeVideoPermanently(video)
    if (!removed) return { error: t("server.common.videoNotFound") }

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.trash)
    revalidatePath(ROUTES.video(video.publicId))
    return { ok: true as const }
}

/** Deletes a folder (super admin only), releasing its videos to the workspace root and turning Folder-scope videos Private, then revalidates affected pages. */
export async function deleteAdminFolder(folderId: number) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteFolders") }

    const released = await deleteFolderAndReleaseVideos(folderId, t)
    if ("error" in released) return released

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.folders)
    revalidatePath(ROUTES.folder(released.folderPublicId))
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    for (const publicId of released.videoPublicIds) revalidatePath(ROUTES.video(publicId))
    return { ok: true as const }
}

/** Revokes any active personal or workspace API key (super admin only) and revalidates admin statistics, API keys, and workspace pages. */
export async function disableApiKey(id: string) {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDisableKeys") }

    const result = await db.apiKey.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (result.count === 0) return { error: t("server.admin.apiKeyAlreadyDisabled") }

    log.info("Admin disabled API key", { event: "admin.api_key_disabled", actorId: actor.id, apiKeyId: id })
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.workspace)
    return { ok: true as const }
}

/**
 * Bans a lower-ranked user account (permanently or for a temporary duration), immediately revoking all of their active sessions,
 * and revalidates `/admin`. Staff cannot ban themselves or accounts with an equal or higher role.
 */
export async function banUser(userId: string, reason?: string, duration?: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }
    if (actor.id === userId) return { error: t("server.admin.cannotBanSelf") }

    const trimmedReason = reason?.trim() ?? ""
    if (trimmedReason.length > 200) {
        return { error: t("server.admin.banReasonTooLong") }
    }

    const now = new Date()
    const parsedDuration = parseBanDuration(duration, now, t)
    if ("error" in parsedDuration) return parsedDuration

    const target = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, bannedAt: true, banExpiresAt: true },
    })
    if (!target) return { error: t("server.common.thatAccountNotFound") }
    if (!canBanUser(actor.role, target.role)) {
        return { error: t("server.admin.banBelowRole") }
    }
    if (isUserBanned(target, now)) return { error: t("server.admin.alreadyBanned") }

    await db.$transaction([
        db.user.update({
            where: { id: userId },
            data: { bannedAt: now, banExpiresAt: parsedDuration.expiresAt, banReason: trimmedReason || null },
        }),
        db.userSession.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: now },
        }),
    ])

    log.info("Admin banned user", {
        event: "admin.user_banned",
        actorId: actor.id,
        targetUserId: userId,
        duration: duration ?? "permanent",
    })
    revalidatePath(ROUTES.admin)
    return { ok: true as const }
}

/** Lifts an active permanent or temporary ban on a lower-ranked user account and revalidates `/admin`. */
export async function unbanUser(userId: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }

    const target = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, bannedAt: true, banExpiresAt: true },
    })
    if (!target) return { error: t("server.common.thatAccountNotFound") }
    if (!canBanUser(actor.role, target.role)) {
        return { error: t("server.admin.unbanBelowRole") }
    }
    if (!isUserBanned(target)) return { error: t("server.admin.notBanned") }

    await db.user.update({
        where: { id: userId },
        data: { bannedAt: null, banExpiresAt: null, banReason: null },
    })

    log.info("Admin unbanned user", { event: "admin.user_unbanned", actorId: actor.id, targetUserId: userId })
    revalidatePath(ROUTES.admin)
    return { ok: true as const }
}
