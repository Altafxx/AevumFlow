import { db } from "@/lib/db-client"

export const ACTION_WINDOW_MS = 15 * 60 * 1000
export const ACTION_LOCK_MS = 15 * 60 * 1000

/** Default requests allowed per client IP inside one 15-minute window, for each unauthenticated action. */
export const ACTION_LIMITS = {
    register: 20,
    passwordReset: 10,
    resendVerification: 10,
    setupSmtpTest: 5,
} as const

export type ActionScope = keyof typeof ACTION_LIMITS

const ACTION_LIMIT_ENV: Record<ActionScope, string> = {
    register: "RATE_LIMIT_REGISTER",
    passwordReset: "RATE_LIMIT_PASSWORD_RESET",
    resendVerification: "RATE_LIMIT_RESEND_VERIFICATION",
    setupSmtpTest: "RATE_LIMIT_SETUP_SMTP_TEST",
}

/** Resolves the per-IP request limit for `scope`, honoring its `RATE_LIMIT_*` env var when set to a positive integer. */
export function actionLimitFor(scope: ActionScope, env: Record<string, string | undefined> = process.env): number {
    const raw = env[ACTION_LIMIT_ENV[scope]]?.trim()
    if (!raw || !/^\d+$/.test(raw)) return ACTION_LIMITS[scope]
    const parsed = Number.parseInt(raw, 10)
    return parsed >= 1 ? parsed : ACTION_LIMITS[scope]
}

/**
 * Counts one request from `ip` against `scope`. Up to the scope's limit is allowed per 15-minute window; the request
 * that goes over locks that IP's bucket for 15 minutes. Returns false when the request is refused. Rows share the
 * `LoginThrottle` table under an `action:` key, so they are pruned with the other throttle rows.
 */
export async function takeActionSlot(scope: ActionScope, ip: string | null, now = new Date()): Promise<boolean> {
    const key = `action:${scope}:ip:${ip ?? "unknown"}`
    const row = await db.loginThrottle.findUnique({ where: { key } })
    if (row?.lockedUntil && row.lockedUntil > now) return false

    const windowOpen = row && now.getTime() - row.windowStart.getTime() < ACTION_WINDOW_MS
    const count = windowOpen ? row.failures + 1 : 1
    const locked = count > actionLimitFor(scope)
    const data = locked
        ? { failures: 0, windowStart: now, lockedUntil: new Date(now.getTime() + ACTION_LOCK_MS) }
        : { failures: count, windowStart: windowOpen ? row.windowStart : now, lockedUntil: null }
    await db.loginThrottle.upsert({ where: { key }, create: { key, ...data }, update: data })
    return !locked
}
