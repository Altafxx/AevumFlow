"use server"

import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { authOptions } from "@/lib/auth-options"
import { getServerTranslations } from "@/lib/i18n/server"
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
    const { t } = await getServerTranslations()
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return { error: t("server.sessions.signIn") }
    if (!sessionId.trim()) return { error: t("server.sessions.notFound") }

    const revoked = await revokeUserSessionById(session.user.id, sessionId)
    if (!revoked) return { error: t("server.sessions.notFound") }

    log.info("Session revoked", { event: "session.revoked", userId: session.user.id, sessionId })
    await recordAuditLog({
        scope: AuditScope.USER,
        action: "session.revoke",
        actorId: session.user.id,
        actorLabel: session.user.email ?? session.user.name,
        targetType: "session",
        targetId: sessionId,
    })
    revalidatePath(ROUTES.settings)
    return { ok: true as const }
}

/** Revokes all active sessions for the signed-in user except the current one and revalidates `/settings`. */
export async function revokeOtherSessions() {
    const { t } = await getServerTranslations()
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return { error: t("server.sessions.signIn") }

    const count = await revokeOtherUserSessions(session.user.id, session.sessionId ?? null)
    log.info("Other sessions revoked", { event: "session.revoked_others", userId: session.user.id, count })
    await recordAuditLog({
        scope: AuditScope.USER,
        action: "session.revoke_others",
        actorId: session.user.id,
        actorLabel: session.user.email ?? session.user.name,
        targetType: "session",
        metadata: { count },
    })
    revalidatePath(ROUTES.settings)
    return { ok: true as const, count }
}
