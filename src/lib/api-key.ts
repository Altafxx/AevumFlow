import { createHash, randomBytes } from "crypto"
import { db } from "@/lib/db-client"

const KEY_PREFIX = "af_"
const MAX_ACTIVE_KEYS = 10
const USE_WRITE_INTERVAL_MS = 60_000

export type ApiKeyRecord = {
    id: string
    name: string
    prefix: string
    useCount: number
    createdAt: string
    lastUsedAt: string | null
}

export function generateApiKey() {
    const token = randomBytes(32)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "")
    return `${KEY_PREFIX}${token}`
}

export function hashApiKey(secret: string) {
    return createHash("sha256").update(secret).digest("hex")
}

export function isApiKeyShape(secret: string) {
    return /^af_[A-Za-z0-9_-]{40,128}$/.test(secret)
}

function toRecord(row: {
    id: string
    name: string
    prefix: string
    useCount: number
    createdAt: Date
    lastUsedAt: Date | null
}): ApiKeyRecord {
    return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        useCount: row.useCount,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    }
}

export async function listApiKeysForUser(userId: string) {
    const rows = await db.apiKey.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, prefix: true, useCount: true, createdAt: true, lastUsedAt: true },
    })
    return rows.map(toRecord)
}

export async function createApiKeyForUser(userId: string, rawName: string) {
    const name = rawName.trim()
    if (!name) return { error: "Enter a name for this key" as const }
    if (name.length > 60) return { error: "Name must be 60 characters or fewer" as const }
    if (/[\u0000-\u001F]/.test(name)) return { error: "Name cannot include line breaks" as const }

    const secret = generateApiKey()
    const active = await db.apiKey.count({ where: { userId, revokedAt: null } })
    if (active >= MAX_ACTIVE_KEYS) {
        return { error: `You can have up to ${MAX_ACTIVE_KEYS} active API keys` as const }
    }

    try {
        const row = await db.$transaction(async (tx) => {
            const current = await tx.apiKey.count({ where: { userId, revokedAt: null } })
            if (current >= MAX_ACTIVE_KEYS) {
                throw new Error("LIMIT")
            }
            return tx.apiKey.create({
                data: {
                    userId,
                    name,
                    prefix: secret.slice(0, 11),
                    keyHash: hashApiKey(secret),
                },
                select: { id: true, name: true, prefix: true, useCount: true, createdAt: true, lastUsedAt: true },
            })
        })
        return { secret, apiKey: toRecord(row) }
    } catch (error) {
        if (error instanceof Error && error.message.includes("LIMIT")) {
            return { error: `You can have up to ${MAX_ACTIVE_KEYS} active API keys` as const }
        }
        console.error("Could not create API key", error)
        return { error: "Could not create the API key" as const }
    }
}

export async function revokeApiKeyForUser(userId: string, id: string) {
    const result = await db.apiKey.updateMany({
        where: { id, userId, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (result.count === 0) return { error: "API key not found" as const }
    return { message: "API key revoked" as const }
}

export async function viewerForApiKey(secret: string) {
    if (!isApiKeyShape(secret)) return null
    const row = await db.apiKey.findUnique({
        where: { keyHash: hashApiKey(secret) },
        select: {
            id: true,
            revokedAt: true,
            lastUsedAt: true,
            user: { select: { id: true, role: true } },
        },
    })
    if (!row || row.revokedAt) return null

    const stale = !row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > USE_WRITE_INTERVAL_MS
    if (stale) {
        try {
            await db.apiKey.update({
                where: { id: row.id },
                data: { lastUsedAt: new Date() },
            })
        } catch (error) {
            console.error("Could not record API key use", error)
        }
    }

    return { userId: row.user.id, role: row.user.role, apiKeyId: row.id }
}
