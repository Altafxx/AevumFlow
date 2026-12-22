"use server"
import { ROUTES } from "@/lib/routes"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { createApiKeyForUser, listApiKeysForUser, revokeApiKeyForUser, updateApiKeyForUser, type ApiKeyExpiryInput } from "@/lib/api-key"

async function signedInUserId() {
    const actor = await getActor()
    if (!actor.id) return null
    return actor.id
}

export async function fetchApiKeys() {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to manage API keys" as const }
    const keys = await listApiKeysForUser(userId)
    return { keys }
}

export async function createApiKey(name: string, input?: ApiKeyExpiryInput | boolean) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to create an API key" as const }
    const result = await createApiKeyForUser(userId, name, input)
    if ("error" in result) return result
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

export async function revokeApiKey(id: string) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to revoke an API key" as const }
    const result = await revokeApiKeyForUser(userId, id)
    if ("error" in result) return result
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}

export async function updateApiKey(id: string, name: string, input: ApiKeyExpiryInput) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to change an API key" as const }
    const result = await updateApiKeyForUser(userId, id, name, {
        disableExpiry: input?.disableExpiry === true,
        expiresAt: typeof input?.expiresAt === "string" ? input.expiresAt : null,
    })
    if ("error" in result) return result
    revalidatePath(ROUTES.apiKeys)
    revalidatePath(ROUTES.statistics)
    revalidatePath(ROUTES.adminStatistics)
    return result
}
