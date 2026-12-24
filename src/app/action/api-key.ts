"use server"
import { ROUTES } from "@/lib/routes"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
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

/** Lists the signed-in user's personal API keys. */
export async function fetchApiKeys() {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to manage API keys" as const }
    const keys = await listApiKeysForUser(userId)
    return { keys }
}

/** Creates a personal API key for the signed-in user and revalidates API key and statistics pages. */
export async function createApiKey(name: string, input?: ApiKeyExpiryInput | boolean) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to create an API key" as const }
    const result = await createApiKeyForUser(userId, name, input)
    if ("error" in result) return result
    log.info("Personal API key created", { event: "api_key.created", scope: "personal", userId, apiKeyId: result.apiKey.id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Revokes one of the signed-in user's personal API keys and revalidates API key and statistics pages. */
export async function revokeApiKey(id: string) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to revoke an API key" as const }
    const result = await revokeApiKeyForUser(userId, id)
    if ("error" in result) return result
    log.info("Personal API key revoked", { event: "api_key.revoked", scope: "personal", userId, apiKeyId: id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Updates a personal API key's name, expiry, and optional allowed origin for the signed-in user, then revalidates API key and statistics pages. */
export async function updateApiKey(id: string, name: string, input: ApiKeyExpiryInput) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to change an API key" as const }
    const result = await updateApiKeyForUser(userId, id, name, {
        disableExpiry: input?.disableExpiry === true,
        expiresAt: typeof input?.expiresAt === "string" ? input.expiresAt : null,
        allowedOrigin: typeof input?.allowedOrigin === "string" ? input.allowedOrigin : null,
    })
    if ("error" in result) return result
    log.info("Personal API key updated", { event: "api_key.updated", scope: "personal", userId, apiKeyId: id })
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

/** Resolves the current workspace and verifies that the signed-in actor is its Owner or Admin. */
async function workspaceKeyManager() {
    const actor = await getActor()
    if (!actor.id) return { error: "Sign in to manage workspace API keys" as const }
    const context = await getWorkspaceContext(actor)
    if (!context) return { error: "No active workspace" as const }
    const { role, id } = context.current
    if (role !== WorkspaceRole.OWNER && role !== WorkspaceRole.ADMIN) {
        return { error: "Only workspace owners and admins can manage workspace API keys" as const }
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
