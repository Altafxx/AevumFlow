import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import { AuditScope } from "@/generated/prisma/enums"

export { AuditScope }

const log = createLogger("audit")

export { AUDIT_LOG_RETENTION_DAYS, AUDIT_LOG_RETENTION_MS } from "@/lib/audit-retention"

/** Rows loaded per page in Admin, Workspace, and User audit views. */
export const AUDIT_LOG_PAGE_SIZE = 50

export type AuditAction =
    // Auth & account (USER)
    | "auth.register"
    | "auth.login"
    | "auth.login_failed"
    | "auth.logout"
    | "auth.password_reset"
    | "auth.email_verify"
    | "auth.verification_resend"
    | "auth.password_reset_request"
    | "auth.two_factor_code_sent"
    | "profile.update"
    | "profile.password_change"
    | "profile.email_change"
    | "profile.privacy_change"
    | "profile.two_factor_change"
    | "profile.two_factor_setup_start"
    | "profile.code_sent"
    | "profile.code_verified"
    | "profile.change_cancelled"
    | "session.revoke"
    | "session.revoke_others"
    | "api_key.create"
    | "api_key.revoke"
    | "api_key.update"
    // Workspace & content (WORKSPACE)
    | "video.upload"
    | "video.update"
    | "video.visibility_change"
    | "video.trash"
    | "video.restore"
    | "video.purge"
    | "folder.create"
    | "folder.delete"
    | "folder.access_update"
    | "folder.member_add"
    | "folder.member_role"
    | "folder.member_remove"
    | "workspace.create"
    | "workspace.update"
    | "workspace.delete"
    | "workspace.member_role"
    | "workspace.member_remove"
    | "workspace.member_leave"
    | "workspace.invite_create"
    | "workspace.invite_accept"
    | "workspace.invite_revoke"
    | "workspace.api_key_create"
    | "workspace.api_key_revoke"
    | "workspace.api_key_update"
    | "workspace.switch"
    | "video.purge_expired"
    // Admin (ADMIN)
    | "admin.user_profile_update"
    | "admin.user_role_change"
    | "admin.user_ban"
    | "admin.user_unban"
    | "admin.video_update"
    | "admin.video_trash"
    | "admin.video_restore"
    | "admin.video_purge"
    | "admin.folder_rename"
    | "admin.folder_delete"
    | "admin.api_key_disable"
    | "admin.settings_update"
    | "admin.smtp_update"
    | "admin.smtp_toggle"
    | "admin.queue_retry"
    | "admin.placeholder_update"
    | "admin.setup_complete"
    | "admin.smtp_test"
    | "admin.setup_smtp_test"
    | "admin.bulk_video_trash"
    | "admin.bulk_video_restore"
    | "admin.bulk_video_purge"
    | "admin.bulk_role_change"

export type AuditTargetType = "user" | "video" | "folder" | "workspace" | "api_key" | "invite" | "settings" | "session"

export type AuditLogInput = {
    scope: AuditScope
    action: AuditAction
    actorId?: string | null
    actorLabel?: string | null
    workspaceId?: string | null
    targetType?: AuditTargetType | null
    targetId?: string | number | null
    targetLabel?: string | null
    ip?: string | null
    userAgent?: string | null
    metadata?: Record<string, unknown> | null
}

function clip(value: string | null | undefined, max: number): string | null {
    if (!value) return null
    const trimmed = value.trim()
    if (!trimmed) return null
    return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

/** Records an event about one video, labelled with its title so the entry stays readable after the video is gone. */
export async function recordVideoAuditLog(
    scope: AuditScope,
    action: AuditAction,
    actorId: string | null,
    video: { id: number; title: string; workspaceId: string },
    metadata?: Record<string, unknown>,
): Promise<void> {
    await recordAuditLog({
        scope,
        action,
        actorId,
        workspaceId: video.workspaceId,
        targetType: "video",
        targetId: video.id,
        targetLabel: video.title,
        metadata,
    })
}

async function userLabel(id: string): Promise<string | null> {
    const user = await db.user.findUnique({ where: { id }, select: { email: true, username: true, name: true } })
    return user ? (user.email ?? user.username ?? user.name) : null
}

function serializeMetadata(metadata: Record<string, unknown> | null | undefined): string | null {
    if (!metadata || Object.keys(metadata).length === 0) return null
    try {
        const json = JSON.stringify(metadata)
        return json.length > 2000 ? json.slice(0, 2000) : json
    } catch {
        return null
    }
}

/**
 * Records an audit log entry. Failures are logged and swallowed so a transient DB error
 * never blocks sign-in, uploads, or moderation actions. Never pass secrets in `metadata`.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
    try {
        const [actorLabel, targetLabel] = await Promise.all([
            input.actorLabel || !input.actorId ? input.actorLabel : userLabel(input.actorId),
            input.targetLabel || input.targetType !== "user" || input.targetId == null
                ? input.targetLabel
                : userLabel(String(input.targetId)),
        ])
        await db.auditLog.create({
            data: {
                scope: input.scope,
                action: input.action,
                actorId: input.actorId ?? null,
                actorLabel: clip(actorLabel, 160),
                workspaceId: input.workspaceId ?? null,
                targetType: input.targetType ?? null,
                targetId: input.targetId != null ? clip(String(input.targetId), 120) : null,
                targetLabel: clip(targetLabel, 200),
                ip: clip(input.ip, 64),
                userAgent: clip(input.userAgent, 256),
                metadata: serializeMetadata(input.metadata),
            },
        })
    } catch (error) {
        log.error("Failed to record audit log", { action: input.action, scope: input.scope, err: error })
    }
}
