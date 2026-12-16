"use server"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { createApiKeyForUser, listApiKeysForUser, revokeApiKeyForUser } from "@/lib/api-key"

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

export async function createApiKey(name: string) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to create an API key" as const }
    const result = await createApiKeyForUser(userId, name)
    if ("error" in result) return result
    revalidatePath("/api-keys")
    return result
}

export async function revokeApiKey(id: string) {
    const userId = await signedInUserId()
    if (!userId) return { error: "Sign in to revoke an API key" as const }
    const result = await revokeApiKeyForUser(userId, id)
    if ("error" in result) return result
    revalidatePath("/api-keys")
    return result
}
