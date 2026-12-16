"use server"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { isStaffRole } from "@/lib/permission-map"

export async function updateSiteSettings(input: {
    requireEmailVerification: boolean
    homeHoverPreview: HomeHoverPreview
}) {
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) {
        return { error: "You do not have permission to change these settings" }
    }

    if (!isHomeHoverPreview(input.homeHoverPreview)) {
        return { error: "Choose a hover style" }
    }

    await db.siteSettings.upsert({
        where: { id: 1 },
        update: {
            requireEmailVerification: input.requireEmailVerification,
            homeHoverPreview: input.homeHoverPreview,
        },
        create: {
            id: 1,
            requireEmailVerification: input.requireEmailVerification,
            homeHoverPreview: input.homeHoverPreview,
        },
    })

    revalidatePath("/")
    revalidatePath("/admin")
    revalidatePath("/register")

    return { ok: true as const }
}
