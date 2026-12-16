import { db } from "@/lib/db-client"
import { canChangeUserRole, isRole, type Role } from "@/lib/permission-map"

export async function changeUserRole(input: {
    actorId: string
    userId: string
    nextRole: Role
}): Promise<{ error: string } | { ok: true; transferred: boolean }> {
    if (input.actorId === input.userId) {
        return { error: "You cannot change your own role" }
    }

    try {
        return await db.$transaction(async (tx) => {
            const [actor, target, superAdminCount] = await Promise.all([
                tx.user.findUnique({ where: { id: input.actorId }, select: { role: true } }),
                tx.user.findUnique({ where: { id: input.userId }, select: { role: true } }),
                tx.user.count({ where: { role: "SUPER_ADMIN" } }),
            ])

            if (!actor || !target) return { error: "That account was not found" }
            if (!canChangeUserRole(actor.role, target.role, input.nextRole)) {
                return { error: "You can only change accounts below your role, up to your own role" }
            }
            if (target.role === input.nextRole) return { ok: true, transferred: false }
            if (superAdminCount !== 1) {
                return { error: "There must be exactly one super admin before this change" }
            }

            if (input.nextRole === "SUPER_ADMIN") {
                await tx.user.update({ where: { id: input.actorId }, data: { role: "ADMIN" } })
                await tx.user.update({ where: { id: input.userId }, data: { role: "SUPER_ADMIN" } })
                return { ok: true, transferred: true }
            }

            await tx.user.update({ where: { id: input.userId }, data: { role: input.nextRole } })
            return { ok: true, transferred: false }
        })
    } catch (error) {
        console.error("Could not change role", error)
        return { error: "Could not change that role" }
    }
}

export function parseRole(value: string): Role | null {
    return isRole(value) ? value : null
}
