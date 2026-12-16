import { db } from "@/lib/db-client"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"

export type SiteSettings = {
    requireEmailVerification: boolean
    homeHoverPreview: HomeHoverPreview
}

const DEFAULT_SETTINGS: SiteSettings = {
    requireEmailVerification: false,
    homeHoverPreview: "zoom",
}

export async function getSiteSettings(): Promise<SiteSettings> {
    const row = await db.siteSettings.findUnique({ where: { id: 1 } })
    if (!row) {
        const created = await db.siteSettings.create({
            data: { id: 1, ...DEFAULT_SETTINGS },
        })
        return {
            requireEmailVerification: created.requireEmailVerification,
            homeHoverPreview: "zoom",
        }
    }

    return {
        requireEmailVerification: row.requireEmailVerification,
        homeHoverPreview: isHomeHoverPreview(row.homeHoverPreview) ? row.homeHoverPreview : "zoom",
    }
}
