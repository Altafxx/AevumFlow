import { createHash, randomBytes } from "crypto"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { isUserBanned } from "@/lib/user-ban"
import { isApiKeyExpired } from "@/lib/api-key-expiry"
import { MAX_ACTIVE_API_KEYS as MAX_ACTIVE_KEYS, readApiKeyWrite, type ApiKeyWriteInput } from "@/lib/schemas/api-key"
import { createLogger } from "@/lib/logger"

const log = createLogger("api-key")

const KEY_PREFIX = "af_"
const USE_WRITE_INTERVAL_MS = 60_000

export { API_KEY_EXPIRY_MONTHS, defaultApiKeyExpiry, isApiKeyExpired } from "@/lib/api-key-expiry"

export type ApiKeyRecord = {
    id: string
    name: string
    prefix: string
    allowedOrigin: string | null
    useCount: number
    createdAt: string
    lastUsedAt: string | null
    expiresAt: string | null
}

/** Generates a new `af_`-prefixed URL-safe random API key secret. */
export function generateApiKey() {
    const token = randomBytes(32)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "")
    return `${KEY_PREFIX}${token}`
}

/** Returns the hex-encoded SHA-256 hash stored in the database for an API key secret. */
export function hashApiKey(secret: string) {
    return createHash("sha256").update(secret).digest("hex")
}

/** Checks whether a string matches the expected `af_` API key format before hitting the database. */
export function isApiKeyShape(secret: string) {
    return /^af_[A-Za-z0-9_-]{40,128}$/.test(secret)
}

const keyFields = {
    id: true,
    name: true,
    prefix: true,
    allowedOrigin: true,
    useCount: true,
    createdAt: true,
    lastUsedAt: true,
    expiresAt: true,
} as const

function toRecord(row: {
    id: string
    name: string
    prefix: string
    allowedOrigin: string | null
    useCount: number
    createdAt: Date
    lastUsedAt: Date | null
    expiresAt: Date | null
}): ApiKeyRecord {
    return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        allowedOrigin: row.allowedOrigin,
        useCount: row.useCount,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    }
}

function usableKeyWhere(userId: string, now = new Date()) {
    return {
        userId,
        workspaceId: null,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    }
}

function usableWorkspaceKeyWhere(workspaceId: string, now = new Date()) {
    return {
        workspaceId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    }
}

/** Lists all non-revoked personal API keys for a user, newest first (excludes workspace keys). */
export async function listApiKeysForUser(userId: string) {
    const rows = await db.apiKey.findMany({
        where: { userId, workspaceId: null, revokedAt: null },
        orderBy: { createdAt: "desc" },
        select: keyFields,
    })
    return rows.map(toRecord)
}

/** Lists all non-revoked API keys belonging to a workspace, newest first. */
export async function listApiKeysForWorkspace(workspaceId: string) {
    const rows = await db.apiKey.findMany({
        where: { workspaceId, revokedAt: null },
        orderBy: { createdAt: "desc" },
        select: keyFields,
    })
    return rows.map(toRecord)
}

export type ApiKeyExpiryInput = ApiKeyWriteInput

/**
 * Creates a personal API key for `userId`, enforcing the 10 active (non-revoked, non-expired) key
 * limit inside a transaction. Returns the plaintext secret once alongside the saved record.
 */
export async function createApiKeyForUser(userId: string, rawName: string, input?: ApiKeyExpiryInput | boolean) {
    const { t, locale } = await getServerTranslations()
    const parsed = readApiKeyWrite(rawName, input, undefined, locale)
    if ("error" in parsed) return parsed
    const name = parsed.name
    const expiresAt = parsed.expiresAt
    const secret = generateApiKey()
    const active = await db.apiKey.count({ where: usableKeyWhere(userId) })
    if (active >= MAX_ACTIVE_KEYS) {
        return { error: t("server.apiKey.userLimit", { count: MAX_ACTIVE_KEYS }) }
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
                    allowedOrigin: parsed.allowedOrigin,
                    expiresAt,
                },
                select: keyFields,
            })
        })
        return { secret, apiKey: toRecord(row) }
    } catch (error) {
        if (error instanceof Error && error.message.includes("LIMIT")) {
            return { error: t("server.apiKey.userLimit", { count: MAX_ACTIVE_KEYS }) }
        }
        log.error("Could not create API key", { userId, err: error })
        return { error: t("server.apiKey.createFailed") }
    }
}

/** Soft-revokes a personal API key owned by `userId` by setting `revokedAt`. */
export async function revokeApiKeyForUser(userId: string, id: string) {
    const { t } = await getServerTranslations()
    const result = await db.apiKey.updateMany({
        where: { id, userId, workspaceId: null, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (result.count === 0) return { error: t("server.apiKey.notFound") }
    return { message: t("server.apiKey.revoked") }
}

/** Validates and updates the name, expiry, and allowed origin of a user's active personal API key. */
export async function updateApiKeyForUser(userId: string, id: string, rawName: string, input: ApiKeyExpiryInput) {
    const { t, locale } = await getServerTranslations()
    const parsed = readApiKeyWrite(rawName, input, undefined, locale)
    if ("error" in parsed) return parsed
    const result = await db.apiKey.updateMany({
        where: { id, userId, workspaceId: null, revokedAt: null },
        data: { name: parsed.name, expiresAt: parsed.expiresAt, allowedOrigin: parsed.allowedOrigin },
    })
    if (result.count === 0) return { error: t("server.apiKey.notFound") }
    return {
        name: parsed.name,
        expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
        allowedOrigin: parsed.allowedOrigin,
    }
}

/**
 * Creates a workspace-scoped API key, enforcing the 10 active key limit per workspace inside a
 * transaction. Returns the plaintext secret once alongside the saved record.
 */
export async function createApiKeyForWorkspace(
    workspaceId: string,
    creatorUserId: string,
    rawName: string,
    input?: ApiKeyExpiryInput | boolean,
) {
    const { t, locale } = await getServerTranslations()
    const parsed = readApiKeyWrite(rawName, input, undefined, locale)
    if ("error" in parsed) return parsed
    const name = parsed.name
    const expiresAt = parsed.expiresAt
    const secret = generateApiKey()
    const active = await db.apiKey.count({ where: usableWorkspaceKeyWhere(workspaceId) })
    if (active >= MAX_ACTIVE_KEYS) {
        return { error: t("server.apiKey.workspaceLimit", { count: MAX_ACTIVE_KEYS }) }
    }

    try {
        const row = await db.$transaction(async (tx) => {
            const current = await tx.apiKey.count({ where: usableWorkspaceKeyWhere(workspaceId) })
            if (current >= MAX_ACTIVE_KEYS) {
                throw new Error("LIMIT")
            }
            return tx.apiKey.create({
                data: {
                    userId: creatorUserId,
                    workspaceId,
                    name,
                    prefix: secret.slice(0, 11),
                    keyHash: hashApiKey(secret),
                    allowedOrigin: parsed.allowedOrigin,
                    expiresAt,
                },
                select: keyFields,
            })
        })
        return { secret, apiKey: toRecord(row) }
    } catch (error) {
        if (error instanceof Error && error.message.includes("LIMIT")) {
            return { error: t("server.apiKey.workspaceLimit", { count: MAX_ACTIVE_KEYS }) }
        }
        log.error("Could not create workspace API key", { workspaceId, err: error })
        return { error: t("server.apiKey.createFailed") }
    }
}

/** Soft-revokes a workspace API key by setting `revokedAt`. */
export async function revokeApiKeyForWorkspace(workspaceId: string, id: string) {
    const { t } = await getServerTranslations()
    const result = await db.apiKey.updateMany({
        where: { id, workspaceId, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (result.count === 0) return { error: t("server.apiKey.notFound") }
    return { message: t("server.apiKey.revoked") }
}

/** Validates and updates the name, expiry, and allowed origin of an active workspace API key. */
export async function updateApiKeyForWorkspace(workspaceId: string, id: string, rawName: string, input: ApiKeyExpiryInput) {
    const { t, locale } = await getServerTranslations()
    const parsed = readApiKeyWrite(rawName, input, undefined, locale)
    if ("error" in parsed) return parsed
    const result = await db.apiKey.updateMany({
        where: { id, workspaceId, revokedAt: null },
        data: { name: parsed.name, expiresAt: parsed.expiresAt, allowedOrigin: parsed.allowedOrigin },
    })
    if (result.count === 0) return { error: t("server.apiKey.notFound") }
    return {
        name: parsed.name,
        expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
        allowedOrigin: parsed.allowedOrigin,
    }
}

export type ApiKeyViewer =
    | { kind: "user"; userId: string; role: string; apiKeyId: string; allowedOrigin: string | null }
    | { kind: "workspace"; workspaceId: string; apiKeyId: string; allowedOrigin: string | null }

/**
 * Re-checks the API key that minted a playback token on every request. The key must still exist, not be revoked or
 * expired, and for a personal key its owner must not be banned, the same rules `viewerForApiKey` applies. Returns the
 * key's scope and origin rule, or null.
 */
export async function activePlaybackKey(apiKeyId: string): Promise<{
    userId: string | null
    workspaceId: string | null
    allowedOrigin: string | null
} | null> {
    const row = await db.apiKey.findUnique({
        where: { id: apiKeyId },
        select: {
            userId: true,
            workspaceId: true,
            allowedOrigin: true,
            revokedAt: true,
            expiresAt: true,
            user: { select: { bannedAt: true, banExpiresAt: true } },
        },
    })
    if (!row || row.revokedAt || isApiKeyExpired(row.expiresAt)) return null
    if (!row.workspaceId && isUserBanned(row.user)) return null
    return {
        userId: row.workspaceId ? null : row.userId,
        workspaceId: row.workspaceId,
        allowedOrigin: row.allowedOrigin,
    }
}

/**
 * Authenticates a raw API key secret, returning a user or workspace viewer or null if malformed,
 * revoked, or expired. Throttles `lastUsedAt` database writes to at most once per minute.
 */
export async function viewerForApiKey(secret: string): Promise<ApiKeyViewer | null> {
    if (!isApiKeyShape(secret)) return null
    const row = await db.apiKey.findUnique({
        where: { keyHash: hashApiKey(secret) },
        select: {
            id: true,
            workspaceId: true,
            allowedOrigin: true,
            revokedAt: true,
            expiresAt: true,
            lastUsedAt: true,
            user: { select: { id: true, role: true, bannedAt: true, banExpiresAt: true } },
        },
    })
    if (!row || row.revokedAt || isApiKeyExpired(row.expiresAt)) return null
    if (!row.workspaceId && isUserBanned(row.user)) return null

    const stale = !row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > USE_WRITE_INTERVAL_MS
    if (stale) {
        try {
            await db.apiKey.update({
                where: { id: row.id },
                data: { lastUsedAt: new Date() },
            })
        } catch (error) {
            log.error("Could not record API key use", { apiKeyId: row.id, err: error })
        }
    }

    if (row.workspaceId) {
        return { kind: "workspace", workspaceId: row.workspaceId, apiKeyId: row.id, allowedOrigin: row.allowedOrigin }
    }

    return { kind: "user", userId: row.user.id, role: row.user.role, apiKeyId: row.id, allowedOrigin: row.allowedOrigin }
}
