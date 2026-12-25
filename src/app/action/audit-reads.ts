"use server"

import { getActor } from "@/lib/access"
import { AUDIT_LOG_PAGE_SIZE, AuditScope } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { isStaffRole } from "@/lib/permission-map"
import { accessibleFolderWhere, getWorkspaceContext } from "@/lib/workspace"
import { WorkspaceRole } from "@/lib/workspace-roles"

/**
 * One audit event, with names resolved for display. `actorName` and `targetName` are null when the
 * account or item is gone and the viewer may not see the snapshot taken when the event happened.
 */
export type AuditLogEntry = {
    id: string
    createdAt: string
    scope: AuditScope
    action: string
    actorName: string | null
    isSelf: boolean
    workspaceName: string | null
    targetType: string | null
    targetName: string | null
    /** Folder the event happened in (folder member changes), when the viewer may see its name. */
    folderName: string | null
    ip: string | null
    metadata: string | null
}

export type AuditLogPage = {
    rows: AuditLogEntry[]
    total: number
    hasMore: boolean
}

type AuditView = "admin" | "workspace" | "user"

type Viewer = { view: AuditView; id: string; isWorkspaceOwner?: boolean }

type AuditRow = {
    id: string
    createdAt: Date
    scope: AuditScope
    action: string
    actorId: string | null
    actorLabel: string | null
    targetType: string | null
    targetId: string | null
    targetLabel: string | null
    ip: string | null
    metadata: string | null
    workspace: { name: string } | null
    actor: { name: string | null; username: string | null } | null
}

function normalizeOffset(offset: unknown): number {
    return typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0 ? offset : 0
}

function displayName(user: { name: string | null; username: string | null }): string | null {
    return user.name?.trim() || (user.username ? `@${user.username}` : null)
}

function parseMetadata(raw: string | null): Record<string, unknown> {
    if (!raw) return {}
    try {
        const value: unknown = JSON.parse(raw)
        return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    } catch {
        return {}
    }
}

function folderIdOf(row: AuditRow, meta: Record<string, unknown>): number | null {
    const raw = row.targetType === "folder" ? row.targetId : meta.folderId
    const id = Number(raw)
    return raw != null && Number.isSafeInteger(id) ? id : null
}

/**
 * Turns rows into display entries. Current names win over the snapshot. Only staff see the snapshot
 * (usually an email) for deleted accounts, and only staff and the account owner see IP addresses.
 * In the workspace view a folder's name is shown only to the workspace Owner, the person who acted,
 * or someone who can open the folder, matching who sees folder names elsewhere.
 */
async function toEntries(rows: AuditRow[], viewer: Viewer): Promise<AuditLogEntry[]> {
    const metas = rows.map((row) => parseMetadata(row.metadata))
    const userTargetIds = [...new Set(rows.filter((row) => row.targetType === "user" && row.targetId).map((row) => row.targetId!))]
    const videoTargetIds = [
        ...new Set(
            rows
                .filter((row) => row.targetType === "video" && row.targetId)
                .map((row) => Number(row.targetId))
                .filter((id) => Number.isSafeInteger(id)),
        ),
    ]
    const folderIds = [...new Set(rows.map((row, index) => folderIdOf(row, metas[index])).filter((id): id is number => id != null))]
    const checkFolders = viewer.view === "workspace" && !viewer.isWorkspaceOwner && folderIds.length > 0
    const [users, videos, openFolders] = await Promise.all([
        userTargetIds.length
            ? db.user.findMany({ where: { id: { in: userTargetIds } }, select: { id: true, name: true, username: true } })
            : [],
        videoTargetIds.length
            ? db.video.findMany({ where: { id: { in: videoTargetIds } }, select: { id: true, title: true } })
            : [],
        checkFolders
            ? db.folder.findMany({ where: { id: { in: folderIds }, ...accessibleFolderWhere(viewer.id) }, select: { id: true } })
            : [],
    ])
    const userNames = new Map(users.map((user) => [user.id, displayName(user)]))
    const videoTitles = new Map(videos.map((video) => [video.id, video.title]))
    const visibleFolders = new Set(openFolders.map((folder) => folder.id))
    const showSnapshot = viewer.view === "admin"

    return rows.map((row, index) => {
        const meta = metas[index]
        const folderId = folderIdOf(row, meta)
        const folderHidden =
            checkFolders && folderId != null && row.actorId !== viewer.id && !visibleFolders.has(folderId)
        const actorName = row.actor ? displayName(row.actor) : null
        let targetName: string | null = null
        if (row.targetType === "user" && row.targetId) {
            targetName = userNames.get(row.targetId) ?? (showSnapshot ? row.targetLabel : null)
        } else if (row.targetType === "video" && row.targetId) {
            targetName = videoTitles.get(Number(row.targetId)) ?? row.targetLabel
        } else if (row.targetType === "folder" && folderHidden) {
            targetName = null
        } else {
            targetName = row.targetLabel
        }
        const folderName = !folderHidden && typeof meta.folderName === "string" ? meta.folderName : null
        const rest = { ...meta }
        delete rest.folderName
        if (folderHidden && row.targetType === "folder") delete rest.from
        return {
            id: row.id,
            createdAt: row.createdAt.toISOString(),
            scope: row.scope,
            action: row.action,
            actorName: actorName ?? (showSnapshot ? row.actorLabel : null),
            isSelf: row.actorId === viewer.id,
            workspaceName: row.workspace?.name ?? null,
            targetType: row.targetType,
            targetName,
            folderName,
            ip: viewer.view === "workspace" ? null : row.ip,
            metadata: Object.keys(rest).length > 0 ? JSON.stringify(rest) : null,
        }
    })
}

const ROW_INCLUDE = {
    workspace: { select: { name: true } },
    actor: { select: { name: true, username: true } },
} as const

/** Fetches the signed-in user's own audit events, newest first, paged 50 rows at a time. */
export async function fetchUserAuditLogs(offset = 0): Promise<{ error: string } | AuditLogPage> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.common.permissionDenied") }

    const skip = normalizeOffset(offset)
    const where = { actorId: actor.id }
    const [rows, total] = await Promise.all([
        db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: AUDIT_LOG_PAGE_SIZE, include: ROW_INCLUDE }),
        db.auditLog.count({ where }),
    ])
    return {
        rows: await toEntries(rows, { view: "user", id: actor.id }),
        total,
        hasMore: skip + rows.length < total,
    }
}

/** Fetches the current workspace's audit events for workspace Owners and Admins only. */
export async function fetchWorkspaceAuditLogs(
    offset = 0,
): Promise<{ error: string } | (AuditLogPage & { workspaceName: string })> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.common.permissionDenied") }

    const context = await getWorkspaceContext(actor)
    if (!context) return { error: t("server.common.permissionDenied") }
    if (context.current.role !== WorkspaceRole.OWNER && context.current.role !== WorkspaceRole.ADMIN) {
        return { error: t("server.common.permissionDenied") }
    }

    const skip = normalizeOffset(offset)
    const where = { workspaceId: context.current.id }
    const [rows, total] = await Promise.all([
        db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: AUDIT_LOG_PAGE_SIZE, include: ROW_INCLUDE }),
        db.auditLog.count({ where }),
    ])
    return {
        workspaceName: context.current.name,
        rows: await toEntries(rows, { view: "workspace", id: actor.id, isWorkspaceOwner: context.current.role === WorkspaceRole.OWNER }),
        total,
        hasMore: skip + rows.length < total,
    }
}

/** Fetches site-wide audit events for staff (Admin & Super Admin), optionally filtered by scope. */
export async function fetchAdminAuditLogs(
    offset = 0,
    scope: AuditScope | "ALL" = "ALL",
): Promise<{ error: string } | AuditLogPage> {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) return { error: t("server.common.permissionDenied") }

    const skip = normalizeOffset(offset)
    const validScope = scope === AuditScope.ADMIN || scope === AuditScope.WORKSPACE || scope === AuditScope.USER ? scope : null
    const where = validScope ? { scope: validScope } : {}
    const [rows, total] = await Promise.all([
        db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: AUDIT_LOG_PAGE_SIZE, include: ROW_INCLUDE }),
        db.auditLog.count({ where }),
    ])
    return {
        rows: await toEntries(rows, { view: "admin", id: actor.id }),
        total,
        hasMore: skip + rows.length < total,
    }
}
