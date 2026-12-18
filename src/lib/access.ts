import { authOptions } from "@/lib/auth-options"
import { db } from "@/lib/db-client"
import { isStaffRole, roleHasPermission, type Permission, type Role } from "@/lib/permission-map"
import { getServerSession } from "next-auth"

export type Actor = {
    id: string | null
    role: Role
}

export async function getActor(): Promise<Actor> {
    const session = await getServerSession(authOptions)
    const sessionId = session?.user?.id ?? null

    if (sessionId) {
        const user = await db.user.findUnique({
            where: { id: sessionId },
            select: { role: true },
        })
        if (user) return { id: sessionId, role: user.role }
    }

    // A session issued before the database file was recreated still carries the
    // old user id. The signed email identifies the account that exists now.
    const email = session?.user?.email
    if (email) {
        const user = await db.user.findUnique({
            where: { email },
            select: { id: true, role: true },
        })
        if (user) return { id: user.id, role: user.role }
    }

    return { id: null, role: "GUEST" }
}

export async function requirePermission(permission: Permission) {
    const actor = await getActor()
    const allowed = actor.id != null && roleHasPermission(actor.role, permission)
    return { actor, allowed }
}

export function canManageOwned(actor: Actor, ownerId: string | null, permission: Permission) {
    if (!roleHasPermission(actor.role, permission)) return false
    if (isStaffRole(actor.role)) return true
    return actor.id != null && actor.id === ownerId
}
