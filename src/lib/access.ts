import { authOptions } from "@/lib/auth-options"
import { db } from "@/lib/db-client"
import { roleHasPermission, type Permission, type Role } from "@/lib/permission-map"
import { isUserBanned } from "@/lib/user-ban"
import { getServerSession } from "next-auth"

export type Actor =
    | { id: string; role: Role }
    | { id: null; role: null }

/** Resolves the current signed-in actor and fresh site role from the NextAuth session and database, or `{ id: null, role: null }` when unauthenticated or banned. */
export async function getActor(): Promise<Actor> {
    const session = await getServerSession(authOptions)
    const sessionId = session?.user?.id ?? null

    if (sessionId) {
        const user = await db.user.findUnique({
            where: { id: sessionId },
            select: { role: true, bannedAt: true, banExpiresAt: true },
        })
        if (user && !isUserBanned(user)) return { id: sessionId, role: user.role }
    }

    return { id: null, role: null }
}

/** Loads the current actor and reports whether they are signed in and hold the required site `permission`. */
export async function requirePermission(permission: Permission) {
    const actor = await getActor()
    const allowed = actor.id != null && roleHasPermission(actor.role, permission)
    return { actor, allowed }
}
