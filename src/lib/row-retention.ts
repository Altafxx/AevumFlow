import { AUDIT_LOG_RETENTION_MS } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { VIEW_WINDOW_MS } from "@/lib/playback-stats"

const REVOKED_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const THROTTLE_RETENTION_MS = 24 * 60 * 60 * 1000

/**
 * Deletes rows that no longer change any behaviour: playback dedupe rows older than the view window, user sessions that
 * expired or were revoked more than 30 days ago (an unknown or expired session is already rejected), throttle rows
 * whose window closed more than a day ago without a lock still running, and audit log rows past the retention window.
 * Returns the counts removed.
 */
export async function pruneStaleRows(now = new Date()) {
    const [playbackDedupes, userSessions, loginThrottles, auditLogs] = await Promise.all([
        db.playbackDedupe.deleteMany({ where: { countedAt: { lt: new Date(now.getTime() - VIEW_WINDOW_MS) } } }),
        db.userSession.deleteMany({
            where: {
                OR: [
                    { expiresAt: { lt: now } },
                    { revokedAt: { lt: new Date(now.getTime() - REVOKED_SESSION_RETENTION_MS) } },
                ],
            },
        }),
        db.loginThrottle.deleteMany({
            where: {
                windowStart: { lt: new Date(now.getTime() - THROTTLE_RETENTION_MS) },
                OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
            },
        }),
        db.auditLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - AUDIT_LOG_RETENTION_MS) } } }),
    ])
    return {
        playbackDedupes: playbackDedupes.count,
        userSessions: userSessions.count,
        loginThrottles: loginThrottles.count,
        auditLogs: auditLogs.count,
    }
}
