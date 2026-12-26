import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"

const log = createLogger("role-change")
import { Role, canChangeUserRole, isRole } from "@/lib/permission-map"

/**
 * Updates another user's site role inside a transaction while preserving the single `SUPER_ADMIN`
 * invariant and role-ceiling rules. Promoting a user to `SUPER_ADMIN` demotes the acting super admin to `ADMIN`.
 */
export async function changeUserRole(input: {
    actorId: string
    userId: string
    nextRole: Role
}): Promise<{ error: string } | { ok: true; transferred: boolean }> {
    const { t } = await getServerTranslations()
    if (input.actorId === input.userId) {
        return { error: t("server.common.cannotChangeOwnRole") }
    }

    try {
        return await db.$transaction(async (tx) => {
            const [actor, target, superAdminCount] = await Promise.all([
                tx.user.findUnique({ where: { id: input.actorId }, select: { role: true } }),
                tx.user.findUnique({ where: { id: input.userId }, select: { role: true } }),
                tx.user.count({ where: { role: Role.SUPER_ADMIN } }),
            ])

            if (!actor || !target) return { error: t("server.common.thatAccountNotFound") }
            if (!canChangeUserRole(actor.role, target.role, input.nextRole)) {
                return { error: t("server.role.ceiling") }
            }
            if (target.role === input.nextRole) return { ok: true, transferred: false }
            if (superAdminCount !== 1) {
                return { error: t("server.role.singleSuperAdmin") }
            }

            if (input.nextRole === Role.SUPER_ADMIN) {
                await tx.user.update({ where: { id: input.actorId }, data: { role: Role.ADMIN } })
                await tx.user.update({ where: { id: input.userId }, data: { role: Role.SUPER_ADMIN } })
                return { ok: true, transferred: true }
            }

            await tx.user.update({ where: { id: input.userId }, data: { role: input.nextRole } })
            return { ok: true, transferred: false }
        })
    } catch (error) {
        log.error("Could not change role", { err: error })
        return { error: t("server.role.changeFailed") }
    }
}

/** Parses a raw string into a valid site `Role`, or returns null if unrecognized. */
export function parseRole(value: string): Role | null {
    return isRole(value) ? value : null
}
