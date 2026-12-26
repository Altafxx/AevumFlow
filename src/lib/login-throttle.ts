import { db } from "@/lib/db-client"

export const LOGIN_WINDOW_MS = 15 * 60 * 1000
export const LOGIN_LOCK_MS = 15 * 60 * 1000
export const ACCOUNT_FAILURE_LIMIT = 5
export const IP_FAILURE_LIMIT = 20
const PRUNE_AFTER_MS = 24 * 60 * 60 * 1000

export type LoginThrottleKeys = { account: string; ip: string | null }

/**
 * Builds the throttle keys for a sign-in attempt. A known account is keyed by user ID, so its email and
 * username share one counter; an unknown identifier is keyed by its normalized text, so it locks the
 * same way and does not reveal whether the account exists.
 */
export function loginThrottleKeys(userId: string | null, identifier: string, ip: string | null): LoginThrottleKeys {
    return {
        account: userId ? `user:${userId}` : `name:${identifier.trim().replace(/^@/, "").toLowerCase()}`,
        ip: ip ? `ip:${ip}` : null,
    }
}

function limitFor(key: string) {
    return key.startsWith("ip:") ? IP_FAILURE_LIMIT : ACCOUNT_FAILURE_LIMIT
}

/** Reports whether either the account or the IP key is locked at `now`. */
export async function isLoginLocked(keys: LoginThrottleKeys, now = new Date()): Promise<boolean> {
    const ids = [keys.account, keys.ip].filter((key): key is string => Boolean(key))
    const locked = await db.loginThrottle.count({
        where: { key: { in: ids }, lockedUntil: { gt: now } },
    })
    return locked > 0
}

async function recordFailureFor(key: string, now: Date) {
    const row = await db.loginThrottle.findUnique({ where: { key } })
    const windowOpen = row && now.getTime() - row.windowStart.getTime() < LOGIN_WINDOW_MS
    const failures = windowOpen ? row.failures + 1 : 1
    const locks = failures >= limitFor(key)
    const data = locks
        ? { failures: 0, windowStart: now, lockedUntil: new Date(now.getTime() + LOGIN_LOCK_MS) }
        : { failures, windowStart: windowOpen ? row.windowStart : now, lockedUntil: null }
    await db.loginThrottle.upsert({ where: { key }, create: { key, ...data }, update: data })
}

/**
 * Counts one failed sign-in against the account and IP keys. Reaching 5 account failures or 20 IP failures
 * within 15 minutes locks that key for 15 minutes. Also prunes rows idle for over a day.
 */
export async function recordLoginFailure(keys: LoginThrottleKeys, now = new Date()) {
    await recordFailureFor(keys.account, now)
    if (keys.ip) await recordFailureFor(keys.ip, now)
    await db.loginThrottle.deleteMany({
        where: {
            windowStart: { lt: new Date(now.getTime() - PRUNE_AFTER_MS) },
            OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
        },
    })
}

/** Clears the account counter after a correct password or a completed password reset. IP counters are left alone. */
export async function clearAccountLoginThrottle(userId: string) {
    await db.loginThrottle.deleteMany({ where: { key: `user:${userId}` } })
}
