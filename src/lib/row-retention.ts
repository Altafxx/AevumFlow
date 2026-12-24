import { db } from "@/lib/db-client"
import { VIEW_WINDOW_MS } from "@/lib/playback-stats"

const REVOKED_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

/**
 * Deletes rows that no longer change any behaviour: playback dedupe rows older than the view window, and user sessions that
 * expired or were revoked more than 30 days ago (an unknown or expired session is already rejected). Returns the counts removed.
 */
export async function pruneStaleRows(now = new Date()) {
    const [playbackDedupes, userSessions] = await Promise.all([
        db.playbackDedupe.deleteMany({ where: { countedAt: { lt: new Date(now.getTime() - VIEW_WINDOW_MS) } } }),
        db.userSession.deleteMany({
            where: {
                OR: [
                    { expiresAt: { lt: now } },
                    { revokedAt: { lt: new Date(now.getTime() - REVOKED_SESSION_RETENTION_MS) } },
                ],
            },
        }),
    ])
    return { playbackDedupes: playbackDedupes.count, userSessions: userSessions.count }
}
