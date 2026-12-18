import { db } from "@/lib/db-client"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"

export type SiteSettings = {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
}

const DEFAULT_SETTINGS: SiteSettings = {
    requireEmailVerification: false,
    requireApiKeyForPublic: false,
    requireEmailChangeCode: true,
    requirePasswordChangeCode: true,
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
            requireEmailChangeCode: created.requireEmailChangeCode,
            requirePasswordChangeCode: created.requirePasswordChangeCode,
            homeHoverPreview: "zoom",
        }
    }

    return {
        requireEmailVerification: row.requireEmailVerification,
        requireApiKeyForPublic: row.requireApiKeyForPublic,
        requireEmailChangeCode: row.requireEmailChangeCode,
        requirePasswordChangeCode: row.requirePasswordChangeCode,
        homeHoverPreview: isHomeHoverPreview(row.homeHoverPreview) ? row.homeHoverPreview : "zoom",
    }
}
