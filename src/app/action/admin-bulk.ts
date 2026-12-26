"use server"
import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { requireSuperAdmin } from "@/lib/admin-guards"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"
import { isStaffRole, Role } from "@/lib/permission-map"
import { changeUserRole, parseRole } from "@/lib/role-change"
import { ROUTES } from "@/lib/routes"
import { purgeVideoPermanently } from "@/lib/trash"
import { MAX_BULK_ROWS } from "@/components/admin/v1/types"

const log = createLogger("action:admin")

/** `done` rows changed; `skipped` rows were left alone because they no longer qualify (already moved, processing, gone, or out of reach). */
export type BulkResult = { error: string } | { ok: true; done: number; skipped: number }

/** Reads a client-sent list of video IDs, deduplicated, or null when it isn't 1 to `MAX_BULK_ROWS` positive integers. */
function readVideoIds(value: unknown): number[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BULK_ROWS) return null
    if (!value.every((id) => Number.isSafeInteger(id) && id > 0)) return null
    return [...new Set(value as number[])]
}

/** Reads a client-sent list of user IDs, deduplicated, or null when it isn't 1 to `MAX_BULK_ROWS` short non-empty strings. */
function readUserIds(value: unknown): string[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BULK_ROWS) return null
    if (!value.every((id) => typeof id === "string" && id.length > 0 && id.length <= 64)) return null
    return [...new Set(value as string[])]
}

function revalidateVideoPages(publicIds: string[]) {
    for (const path of [ROUTES.admin, ROUTES.adminStatistics, ROUTES.explore, ROUTES.home, ROUTES.folders, ROUTES.trash]) {
        revalidatePath(path)
    }
    for (const publicId of publicIds) revalidatePath(ROUTES.video(publicId))
}

/** Moves the selected videos to Trash (super admin only), skipping ones still processing or already trashed. */
export async function bulkTrashAdminVideos(videoIds: number[]): Promise<BulkResult> {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }
    const ids = readVideoIds(videoIds)
    if (!ids) return { error: t("server.admin.bulkInvalid", { max: MAX_BULK_ROWS }) }

    const targets = await db.video.findMany({
        where: { id: { in: ids }, trashedAt: null, isProcessing: false },
        select: { id: true, publicId: true },
    })
    const { count } = await db.video.updateMany({
        where: { id: { in: targets.map((video) => video.id) }, trashedAt: null, isProcessing: false },
        data: { trashedAt: new Date() },
    })

    log.info("Admin trashed videos in bulk", { event: "admin.videos_trashed", actorId: actor.id, count })
    if (count > 0) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.bulk_video_trash",
            actorId: actor.id,
            targetType: "video",
            metadata: { count, skipped: ids.length - count },
        })
    }
    revalidateVideoPages(targets.map((video) => video.publicId))
    return { ok: true, done: count, skipped: ids.length - count }
}

/** Restores the selected trashed videos (super admin only), skipping ones that are no longer in Trash. */
export async function bulkRestoreAdminVideos(videoIds: number[]): Promise<BulkResult> {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminRestoreVideos") }
    const ids = readVideoIds(videoIds)
    if (!ids) return { error: t("server.admin.bulkInvalid", { max: MAX_BULK_ROWS }) }

    const targets = await db.video.findMany({
        where: { id: { in: ids }, trashedAt: { not: null } },
        select: { id: true, publicId: true },
    })
    const { count } = await db.video.updateMany({
        where: { id: { in: targets.map((video) => video.id) }, trashedAt: { not: null } },
        data: { trashedAt: null },
    })

    log.info("Admin restored videos in bulk", { event: "admin.videos_restored", actorId: actor.id, count })
    if (count > 0) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.bulk_video_restore",
            actorId: actor.id,
            targetType: "video",
            metadata: { count, skipped: ids.length - count },
        })
    }
    revalidateVideoPages(targets.map((video) => video.publicId))
    return { ok: true, done: count, skipped: ids.length - count }
}

/** Permanently deletes the selected trashed videos and their files (super admin only), skipping ones not in Trash or still processing. */
export async function bulkPermanentlyDeleteAdminVideos(videoIds: number[]): Promise<BulkResult> {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.admin.onlySuperAdminDeleteVideos") }
    const ids = readVideoIds(videoIds)
    if (!ids) return { error: t("server.admin.bulkInvalid", { max: MAX_BULK_ROWS }) }

    const targets = await db.video.findMany({
        where: { id: { in: ids }, trashedAt: { not: null }, isProcessing: false },
        select: { id: true, publicId: true, path: true, thumbnail: true },
    })
    let done = 0
    for (const video of targets) {
        if (await purgeVideoPermanently(video)) done++
    }

    log.info("Admin purged videos in bulk", { event: "admin.videos_purged", actorId: actor.id, count: done })
    if (done > 0) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.bulk_video_purge",
            actorId: actor.id,
            targetType: "video",
            metadata: { count: done, skipped: ids.length - done },
        })
    }
    revalidateVideoPages(targets.map((video) => video.publicId))
    return { ok: true, done, skipped: ids.length - done }
}

/**
 * Sets the selected users to one role (staff only), checking each one against the actor's role ceiling exactly like a single
 * change. Handing over the super admin role is one person at a time, so it is never offered in bulk. Users already on that
 * role count as done; ones out of reach (equal or higher role, or the actor) are skipped.
 */
export async function bulkUpdateUserRoles(userIds: string[], role: string): Promise<BulkResult> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }
    const ids = readUserIds(userIds)
    if (!ids) return { error: t("server.admin.bulkInvalid", { max: MAX_BULK_ROWS }) }
    const nextRole = typeof role === "string" ? parseRole(role) : null
    if (!nextRole) return { error: t("server.admin.unknownRole") }
    if (nextRole === Role.SUPER_ADMIN) return { error: t("server.admin.bulkNoHandover") }

    let done = 0
    for (const userId of ids) {
        const result = await changeUserRole({ actorId: actor.id, userId, nextRole })
        if ("ok" in result) done++
    }

    log.info("Admin changed roles in bulk", { event: "admin.roles_changed", actorId: actor.id, role: nextRole, count: done })
    if (done > 0) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.bulk_role_change",
            actorId: actor.id,
            targetType: "user",
            metadata: { role: nextRole, count: done, skipped: ids.length - done },
        })
    }
    revalidatePath(ROUTES.admin)
    return { ok: true, done, skipped: ids.length - done }
}
