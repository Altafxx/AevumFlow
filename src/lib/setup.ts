import { Role } from "@/lib/permission-map"
import { connection } from "next/server"
import { db } from "@/lib/db-client"

/**
 * Checks whether a `SUPER_ADMIN` account exists in the database.
 * Calls `connection()` first so Next.js opts out of static caching during initial setup.
 */
export async function hasSuperAdmin() {
    // Prisma does not opt a route out of static rendering. Without this,
    // the first build caches "redirect to /setup" and keeps serving it
    // after the admin account exists.
    await connection()

    const admin = await db.user.findFirst({
        where: { role: Role.SUPER_ADMIN },
        select: { id: true },
    })

    return admin != null
}
