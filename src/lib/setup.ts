import { db } from "@/lib/db-client"

export async function hasSuperAdmin() {
    const admin = await db.user.findFirst({
        where: { role: "SUPER_ADMIN" },
        select: { id: true },
    })

    return admin != null
}
