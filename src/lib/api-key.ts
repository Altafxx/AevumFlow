import { createHash, randomBytes } from "crypto"
import { db } from "@/lib/db-client"
import { defaultApiKeyExpiry, isApiKeyExpired, parseApiKeyExpiry } from "@/lib/api-key-expiry"

const KEY_PREFIX = "af_"
const MAX_ACTIVE_KEYS = 10
const USE_WRITE_INTERVAL_MS = 60_000

export { API_KEY_EXPIRY_MONTHS, defaultApiKeyExpiry, isApiKeyExpired } from "@/lib/api-key-expiry"

export type ApiKeyRecord = {
    id: string
    name: string
    prefix: string
    useCount: number
    createdAt: string
    lastUsedAt: string | null
    expiresAt: string | null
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

const keyFields = {
    id: true,
    name: true,
    prefix: true,
    useCount: true,
    createdAt: true,
    lastUsedAt: true,
    expiresAt: true,
} as const

function toRecord(row: {
    id: string
    name: string
    prefix: string
    useCount: number
    createdAt: Date
    lastUsedAt: Date | null
    expiresAt: Date | null
}): ApiKeyRecord {
    return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        useCount: row.useCount,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    }
}

function usableKeyWhere(userId: string, now = new Date()) {
    return {
        userId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    }
}

export async function listApiKeysForUser(userId: string) {
    const rows = await db.apiKey.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: "desc" },
        select: keyFields,
    })
    return rows.map(toRecord)
}

export type ApiKeyExpiryInput = {
    disableExpiry?: boolean
    expiresAt?: string | null
}

function expiryFromInput(input?: ApiKeyExpiryInput | boolean): { expiresAt: Date | null } | { error: string } {
    const disableExpiry = typeof input === "boolean" ? input : input?.disableExpiry === true
    const requested = typeof input === "boolean" ? null : input?.expiresAt
    if (disableExpiry) return { expiresAt: null }
    if (requested) {
        const parsed = parseApiKeyExpiry(requested)
        if ("error" in parsed) return { error: parsed.error }
        return { expiresAt: parsed.expiresAt }
    }
    return { expiresAt: defaultApiKeyExpiry() }
}

function parseKeyName(rawName: string): { name: string } | { error: string } {
    const name = rawName.trim()
    if (!name) return { error: "Enter a name for this key" }
    if (name.length > 60) return { error: "Name must be 60 characters or fewer" }
    if (/[\u0000-\u001F]/.test(name)) return { error: "Name cannot include line breaks" }
    return { name }
}

export async function createApiKeyForUser(userId: string, rawName: string, input?: ApiKeyExpiryInput | boolean) {
    const parsedName = parseKeyName(rawName)
    if ("error" in parsedName) return parsedName
    const name = parsedName.name

    const expiry = expiryFromInput(input)
    if ("error" in expiry) return { error: expiry.error }
    const secret = generateApiKey()
    const expiresAt = expiry.expiresAt
    const active = await db.apiKey.count({ where: usableKeyWhere(userId) })
    if (active >= MAX_ACTIVE_KEYS) {
        return { error: `You can have up to ${MAX_ACTIVE_KEYS} active API keys` as const }
    }

    try {
        const row = await db.$transaction(async (tx) => {
            const current = await tx.apiKey.count({ where: usableKeyWhere(userId) })
            if (current >= MAX_ACTIVE_KEYS) {
                throw new Error("LIMIT")
            }
            return tx.apiKey.create({
                data: {
                    userId,
                    name,
                    prefix: secret.slice(0, 11),
                    keyHash: hashApiKey(secret),
                    expiresAt,
                },
                select: keyFields,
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

export async function updateApiKeyForUser(userId: string, id: string, rawName: string, input: ApiKeyExpiryInput) {
    const parsedName = parseKeyName(rawName)
    if ("error" in parsedName) return parsedName
    const expiry = expiryFromInput(input)
    if ("error" in expiry) return { error: expiry.error }
    const result = await db.apiKey.updateMany({
        where: { id, userId, revokedAt: null },
        data: { name: parsedName.name, expiresAt: expiry.expiresAt },
    })
    if (result.count === 0) return { error: "API key not found" as const }
    return {
        name: parsedName.name,
        expiresAt: expiry.expiresAt ? expiry.expiresAt.toISOString() : null,
    }
}

export async function viewerForApiKey(secret: string) {
    if (!isApiKeyShape(secret)) return null
    const row = await db.apiKey.findUnique({
        where: { keyHash: hashApiKey(secret) },
        select: {
            id: true,
            revokedAt: true,
            expiresAt: true,
            lastUsedAt: true,
            user: { select: { id: true, role: true } },
        },
    })
    if (!row || row.revokedAt || isApiKeyExpired(row.expiresAt)) return null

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
