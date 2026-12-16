import { db } from "@/lib/db-client"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"

export type SiteSettings = {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    homeHoverPreview: HomeHoverPreview
}

const DEFAULT_SETTINGS: SiteSettings = {
    requireEmailVerification: false,
    requireApiKeyForPublic: false,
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
            requireApiKeyForPublic: created.requireApiKeyForPublic,
            homeHoverPreview: "zoom",
        }
    }

    return {
        requireEmailVerification: row.requireEmailVerification,
        requireApiKeyForPublic: row.requireApiKeyForPublic,
        homeHoverPreview: isHomeHoverPreview(row.homeHoverPreview) ? row.homeHoverPreview : "zoom",
    }
}
