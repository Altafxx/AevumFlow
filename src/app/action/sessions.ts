"use server"

import { authOptions } from "@/lib/auth-options"
import { ROUTES } from "@/lib/routes"
import {
    listActiveUserSessions,
    revokeOtherUserSessions,
    revokeUserSessionById,
} from "@/lib/user-sessions"
import { getServerSession } from "next-auth"
import { revalidatePath } from "next/cache"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:sessions")

export type UserSessionItem = Awaited<ReturnType<typeof listActiveUserSessions>>[number]

/** Lists active tracked sessions for the signed-in user, or an empty array when unauthenticated. */
export async function fetchMySessions(): Promise<UserSessionItem[]> {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return []
    return listActiveUserSessions(session.user.id, session.sessionId ?? null)
}

/** Revokes a single tracked session owned by the signed-in user and revalidates `/settings`. */
export async function revokeSession(sessionId: string) {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return { error: "Sign in to manage sessions" }
    if (!sessionId.trim()) return { error: "Session not found" }

    const revoked = await revokeUserSessionById(session.user.id, sessionId)
    if (!revoked) return { error: "Session not found" }

    log.info("Session revoked", { event: "session.revoked", userId: session.user.id, sessionId })
    revalidatePath(ROUTES.settings)
    return { ok: true as const }
}

/** Revokes all active sessions for the signed-in user except the current one and revalidates `/settings`. */
export async function revokeOtherSessions() {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return { error: "Sign in to manage sessions" }

    const count = await revokeOtherUserSessions(session.user.id, session.sessionId ?? null)
    log.info("Other sessions revoked", { event: "session.revoked_others", userId: session.user.id, count })
    revalidatePath(ROUTES.settings)
    return { ok: true as const, count }
}
