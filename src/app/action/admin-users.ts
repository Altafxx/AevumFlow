"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:admin")
import { canBanUser, isStaffRole } from "@/lib/permission-map"
import { changeUserRole, parseRole } from "@/lib/role-change"
import { emailSchema, fullNameFromParts, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { isUserBanned, parseBanDuration } from "@/lib/user-ban"
import { requireSuperAdmin } from "@/lib/admin-guards"
import { sendBanNotice } from "@/lib/ban-notice"

/** Changes a user's site role within the staff actor's role ceiling and revalidates `/admin`. */
export async function updateUserRole(userId: string, role: string) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }
    const nextRole = parseRole(role)
    if (!nextRole) return { error: t("server.admin.unknownRole") }

    const result = await changeUserRole({ actorId: actor.id, userId, nextRole })
    if ("ok" in result) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.user_role_change",
            actorId: actor.id,
            targetType: "user",
            targetId: userId,
            metadata: { role: nextRole, transferred: result.transferred },
        })
        revalidatePath(ROUTES.admin)
    }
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

    const before = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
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

    const nextName = fullNameFromParts({ firstName, middleName, lastName })
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.user_profile_update",
        actorId: actor.id,
        targetType: "user",
        targetId: userId,
        metadata: {
            fields: [
                ...(before?.name !== nextName ? ["name"] : []),
                ...(before?.email !== email.data ? ["email"] : []),
            ],
        },
    })
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.adminStatistics)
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

    const key = await db.apiKey.findUnique({ where: { id }, select: { name: true, workspaceId: true, userId: true } })
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.api_key_disable",
        actorId: actor.id,
        workspaceId: key?.workspaceId ?? null,
        targetType: "api_key",
        targetId: id,
        targetLabel: key?.name ?? null,
        metadata: { owner: key?.workspaceId ? null : key?.userId ?? null },
    })
    log.info("Admin disabled API key", { event: "admin.api_key_disabled", actorId: actor.id, apiKeyId: id })
    revalidatePath(ROUTES.adminStatistics)
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.workspace)
    return { ok: true as const }
}

/**
 * Bans a lower-ranked user account (permanently or for a temporary duration), immediately revoking all of their active sessions,
 * and revalidates `/admin`. Staff cannot ban themselves or accounts with an equal or higher role. With `notify`, the user is
 * emailed after the ban is saved; `notice` reports how that went, and a failed email never undoes the ban.
 */
export async function banUser(userId: string, reason?: string, duration?: string, notify?: boolean) {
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
        select: { id: true, role: true, bannedAt: true, banExpiresAt: true, email: true, emailVerified: true },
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
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.user_ban",
        actorId: actor.id,
        targetType: "user",
        targetId: userId,
        targetLabel: target.email,
        metadata: { duration: duration ?? "permanent", reason: trimmedReason || null },
    })
    revalidatePath(ROUTES.admin)
    const notice = await sendBanNotice(
        target,
        { kind: "ban", reason: trimmedReason || null, expiresAt: parsedDuration.expiresAt },
        notify === true,
    )
    return { ok: true as const, notice }
}

/** Lifts an active permanent or temporary ban on a lower-ranked user account and revalidates `/admin`, emailing the user with `notify`. */
export async function unbanUser(userId: string, notify?: boolean) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }

    const target = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, bannedAt: true, banExpiresAt: true, email: true, emailVerified: true },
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
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.user_unban",
        actorId: actor.id,
        targetType: "user",
        targetId: userId,
        targetLabel: target.email,
    })
    revalidatePath(ROUTES.admin)
    const notice = await sendBanNotice(target, { kind: "unban" }, notify === true)
    return { ok: true as const, notice }
}
