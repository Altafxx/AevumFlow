import { ROUTES } from "@/lib/routes"
import { redirect } from "next/navigation"
import { getActor } from "@/lib/access"
import { isStaffRole, isSuperAdminRole } from "@/lib/permission-map"

/** Returns an owner's display name, falling back to their email, or null when there is no owner. */
export function ownerLabel(owner: { name: string | null; email: string | null } | null) {
    return owner?.name || owner?.email || null
}

/** Ensures the caller is signed in as staff, redirecting unauthenticated users to admin login and non-staff users to `/home`. */
export async function requireStaff(from: string) {
    const actor = await getActor()
    if (!actor.id) {
        redirect(ROUTES.adminLoginFrom(from))
    }
    if (!isStaffRole(actor.role)) {
        redirect(ROUTES.home)
    }
    return { id: actor.id, role: actor.role }
}

/** Returns the signed-in super admin's id and role, or null when the caller is not the super admin. */
export async function requireSuperAdmin() {
    const actor = await getActor()
    if (!actor.id || !isSuperAdminRole(actor.role)) return null
    return { id: actor.id, role: actor.role }
}
