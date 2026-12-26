"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { AuditScope, recordAuditLog, type AuditAction } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import {
    createApiKeyForUser,
    createApiKeyForWorkspace,
    listApiKeysForUser,
    listApiKeysForWorkspace,
    revokeApiKeyForUser,
    revokeApiKeyForWorkspace,
    updateApiKeyForUser,
    updateApiKeyForWorkspace,
    type ApiKeyExpiryInput,
} from "@/lib/api-key"
import { getWorkspaceContext } from "@/lib/workspace"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:api-key")

async function signedInUserId() {
    const actor = await getActor()
    if (!actor.id) return null
    return actor.id
}

/** Records an API key event labelled with the key's name; never stores the key or its hash. */
async function recordKeyAudit(action: AuditAction, actorId: string, keyId: string, metadata?: Record<string, unknown>) {
    const key = await db.apiKey.findUnique({ where: { id: keyId }, select: { name: true, workspaceId: true } })
    await recordAuditLog({
        scope: key?.workspaceId ? AuditScope.WORKSPACE : AuditScope.USER,
        action,
        actorId,
        workspaceId: key?.workspaceId ?? null,
        targetType: "api_key",
        targetId: keyId,
        targetLabel: key?.name ?? null,
        metadata,
    })
}

function keySettings(key: { expiresAt: string | null; allowedOrigin: string | null }) {
    return { expiresAt: key.expiresAt, allowedOrigin: key.allowedOrigin }
}

/** Lists the signed-in user's personal API keys. */
export async function fetchApiKeys() {
    const { t } = await getServerTranslations()
    const userId = await signedInUserId()
    if (!userId) return { error: t("server.apiKey.signInManage") }
    const keys = await listApiKeysForUser(userId)
    return { keys }
}

/** Creates a personal API key for the signed-in user and revalidates API key and statistics pages. */
export async function createApiKey(name: string, input?: ApiKeyExpiryInput | boolean) {
    const { t } = await getServerTranslations()
    const userId = await signedInUserId()
    if (!userId) return { error: t("server.apiKey.signInCreate") }
    const result = await createApiKeyForUser(userId, name, input)
    if ("error" in result) return result
    await recordKeyAudit("api_key.create", userId, result.apiKey.id)
    log.info("Personal API key created", { event: "api_key.created", scope: "personal", userId, apiKeyId: result.apiKey.id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Revokes one of the signed-in user's personal API keys and revalidates API key and statistics pages. */
export async function revokeApiKey(id: string) {
    const { t } = await getServerTranslations()
    const userId = await signedInUserId()
    if (!userId) return { error: t("server.apiKey.signInRevoke") }
    const result = await revokeApiKeyForUser(userId, id)
    if ("error" in result) return result
    await recordKeyAudit("api_key.revoke", userId, id)
    log.info("Personal API key revoked", { event: "api_key.revoked", scope: "personal", userId, apiKeyId: id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Updates a personal API key's name, expiry, and optional allowed origin for the signed-in user, then revalidates API key and statistics pages. */
export async function updateApiKey(id: string, name: string, input: ApiKeyExpiryInput) {
    const { t } = await getServerTranslations()
    const userId = await signedInUserId()
    if (!userId) return { error: t("server.apiKey.signInChange") }
    const result = await updateApiKeyForUser(userId, id, name, {
        disableExpiry: input?.disableExpiry === true,
        expiresAt: typeof input?.expiresAt === "string" ? input.expiresAt : null,
        allowedOrigin: typeof input?.allowedOrigin === "string" ? input.allowedOrigin : null,
    })
    if ("error" in result) return result
    await recordKeyAudit("api_key.update", userId, id, keySettings(result))
    log.info("Personal API key updated", { event: "api_key.updated", scope: "personal", userId, apiKeyId: id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Resolves the current workspace and verifies that the signed-in actor is its Owner or Admin. */
async function workspaceKeyManager() {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id) return { error: t("server.apiKey.signInManageWorkspace") }
    const context = await getWorkspaceContext(actor)
    if (!context) return { error: t("server.apiKey.noActiveWorkspace") }
    const { role, id } = context.current
    if (role !== WorkspaceRole.OWNER && role !== WorkspaceRole.ADMIN) {
        return { error: t("server.apiKey.onlyOwnersAdmins") }
    }
    return { userId: actor.id, workspaceId: id }
}

/** Lists API keys for the current workspace; restricted to workspace Owners and Admins. */
export async function fetchWorkspaceApiKeys() {
    const manager = await workspaceKeyManager()
    if ("error" in manager) return { error: manager.error }
    const keys = await listApiKeysForWorkspace(manager.workspaceId)
    return { keys }
}

/** Creates a workspace API key for the current workspace (Owner or Admin only) and revalidates workspace and admin statistics pages. */
export async function createWorkspaceApiKey(name: string, input?: ApiKeyExpiryInput | boolean) {
    const manager = await workspaceKeyManager()
    if ("error" in manager) return { error: manager.error }
    const result = await createApiKeyForWorkspace(manager.workspaceId, manager.userId, name, input)
    if ("error" in result) return result
    await recordKeyAudit("workspace.api_key_create", manager.userId, result.apiKey.id)
    log.info("Workspace API key created", {
        event: "api_key.created",
        scope: "workspace",
        userId: manager.userId,
        workspaceId: manager.workspaceId,
        apiKeyId: result.apiKey.id,
    })
    revalidatePath(ROUTES.workspace)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Revokes a workspace API key in the current workspace (Owner or Admin only) and revalidates workspace and admin statistics pages. */
export async function revokeWorkspaceApiKey(id: string) {
    const manager = await workspaceKeyManager()
    if ("error" in manager) return { error: manager.error }
    const result = await revokeApiKeyForWorkspace(manager.workspaceId, id)
    if ("error" in result) return result
    await recordKeyAudit("workspace.api_key_revoke", manager.userId, id)
    log.info("Workspace API key revoked", {
        event: "api_key.revoked",
        scope: "workspace",
        userId: manager.userId,
        workspaceId: manager.workspaceId,
        apiKeyId: id,
    })
    revalidatePath(ROUTES.workspace)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Updates a workspace API key's name, expiry, and optional allowed origin (Owner or Admin only), then revalidates workspace and admin statistics pages. */
export async function updateWorkspaceApiKey(id: string, name: string, input: ApiKeyExpiryInput) {
    const manager = await workspaceKeyManager()
    if ("error" in manager) return { error: manager.error }
    const result = await updateApiKeyForWorkspace(manager.workspaceId, id, name, {
        disableExpiry: input?.disableExpiry === true,
        expiresAt: typeof input?.expiresAt === "string" ? input.expiresAt : null,
        allowedOrigin: typeof input?.allowedOrigin === "string" ? input.allowedOrigin : null,
    })
    if ("error" in result) return result
    await recordKeyAudit("workspace.api_key_update", manager.userId, id, keySettings(result))
    log.info("Workspace API key updated", {
        event: "api_key.updated",
        scope: "workspace",
        userId: manager.userId,
        workspaceId: manager.workspaceId,
        apiKeyId: id,
    })
    revalidatePath(ROUTES.workspace)
    revalidatePath(ROUTES.adminStatistics)
    return result
}
