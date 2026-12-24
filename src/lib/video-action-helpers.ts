import { revalidatePath } from "next/cache"
import { ROUTES } from "@/lib/routes"
import type { Translate } from "@/lib/i18n/translator"
import { db } from "@/lib/db-client"

/** Wraps an error message in the `{ error }` shape video actions return. */
export function failure(error: string) {
    return { error }
}

/** Revalidates the explore, home, and trash pages that list videos. */
export function revalidateVideoLists() {
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.home)
    revalidatePath(ROUTES.trash)
}

/** Returns an error (worded by `t`) naming any ID that is not an account, or null when all exist. */
export async function allowedUsersError(userIds: readonly string[], t: Translate) {
    if (userIds.length === 0) return null
    const found = await db.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true } })
    const known = new Set(found.map((user) => user.id))
    const missing = userIds.filter((id) => !known.has(id))
    return missing.length > 0 ? t("server.video.noAccountIds", { ids: missing.join(", ") }) : null
}
