import { db } from "@/lib/db-client"
import { headers } from "next/headers"

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000 // 30 days (NextAuth default)
const TOUCH_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes

/** Extracts truncated User-Agent and client IP from incoming Next.js request headers, falling back to nulls outside a request context. */
async function readRequestMetadata(): Promise<{ userAgent: string | null; ipAddress: string | null }> {
    try {
        const h = await headers()
        const userAgent = h.get("user-agent")?.slice(0, 500) ?? null
        const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim()
        const realIp = h.get("x-real-ip")?.trim()
        const ipAddress = (forwarded || realIp || null)?.slice(0, 100) ?? null
        return { userAgent, ipAddress }
    } catch {
        return { userAgent: null, ipAddress: null }
    }
}

/** Creates a new tracked 30-day session row for the user with request metadata and returns its ID. */
export async function createUserSession(userId: string, now = new Date()): Promise<string> {
    const { userAgent, ipAddress } = await readRequestMetadata()
    const created = await db.userSession.create({
        data: {
            userId,
            userAgent,
            ipAddress,
            createdAt: now,
            lastSeenAt: now,
            expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
        },
        select: { id: true },
    })
    return created.id
}

/**
 * Checks whether a tracked session is still active (not revoked and not expired)
 * and throttles `lastSeenAt` updates.
 */
export async function validateAndTouchUserSession(sessionId: string, userId: string, now = new Date()): Promise<boolean> {
    const row = await db.userSession.findUnique({
        where: { id: sessionId },
        select: { userId: true, revokedAt: true, expiresAt: true, lastSeenAt: true },
    })
    if (!row || row.userId !== userId || row.revokedAt !== null || row.expiresAt <= now) {
        return false
    }

    if (now.getTime() - row.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
        await db.userSession.update({
            where: { id: sessionId },
            data: {
                lastSeenAt: now,
                expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
            },
        }).catch(() => undefined)
    }
    return true
}

/** Lists non-revoked, unexpired sessions for a user ordered by most recently seen, flagging `currentSessionId`. */
export async function listActiveUserSessions(userId: string, currentSessionId: string | null, now = new Date()) {
    const rows = await db.userSession.findMany({
        where: {
            userId,
            revokedAt: null,
            expiresAt: { gt: now },
        },
        orderBy: { lastSeenAt: "desc" },
        select: {
            id: true,
            userAgent: true,
            ipAddress: true,
            createdAt: true,
            lastSeenAt: true,
            expiresAt: true,
        },
    })

    return rows.map((row) => ({
        id: row.id,
        userAgent: row.userAgent,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt.toISOString(),
        lastSeenAt: row.lastSeenAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        isCurrent: Boolean(currentSessionId && row.id === currentSessionId),
    }))
}

/** Revokes a single active session owned by the user and returns whether a row was updated. */
export async function revokeUserSessionById(userId: string, sessionId: string, now = new Date()): Promise<boolean> {
    const result = await db.userSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: now },
    })
    return result.count > 0
}

/** Revokes all active sessions for the user except `currentSessionId` (or all if null) and returns the count revoked. */
export async function revokeOtherUserSessions(userId: string, currentSessionId: string | null, now = new Date()): Promise<number> {
    const result = await db.userSession.updateMany({
        where: {
            userId,
            revokedAt: null,
            ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
        data: { revokedAt: now },
    })
    return result.count
}
