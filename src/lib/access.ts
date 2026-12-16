import { authOptions } from "@/app/api/auth/[...nextauth]/route"
import { db } from "@/lib/db-client"
import { isStaffRole, roleHasPermission, type Permission, type Role } from "@/lib/permission-map"
import { getServerSession } from "next-auth"

export type Actor = {
    id: string | null
    role: Role
}

export async function getActor(): Promise<Actor> {
    const session = await getServerSession(authOptions as any)
    const id = session?.user?.id ?? null

    if (!id) return { id: null, role: "GUEST" }

    const user = await db.user.findUnique({
        where: { id },
        select: { role: true },
    })

    return { id, role: user?.role ?? "GUEST" }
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
