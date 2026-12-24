import { db } from "@/lib/db-client"
import { isUserBanned } from "@/lib/user-ban"
import { validateAndTouchUserSession } from "@/lib/user-sessions"

/** Resolves a decoded NextAuth token to its user and current role, or null when the session was revoked or the account is deleted or banned. */
export async function activeSessionViewer(
    token: { sub?: unknown; sessionId?: unknown } | null,
    now = new Date(),
): Promise<{ userId: string; role: string } | null> {
    const userId = typeof token?.sub === "string" ? token.sub : null
    if (!userId) return null
    if (typeof token?.sessionId === "string" && !(await validateAndTouchUserSession(token.sessionId, userId, now))) {
        return null
    }
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { role: true, bannedAt: true, banExpiresAt: true },
    })
    if (!user || isUserBanned(user, now)) return null
    return { userId, role: user.role }
}
