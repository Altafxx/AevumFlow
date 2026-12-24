"use server"

import { requirePermission } from "@/lib/access"
import { getServerTranslations } from "@/lib/i18n/server"
import { storePlaceholderThumbnail, placeholderThumbnailExists } from "@/lib/placeholder-thumbnail"
import { isUploadedFile } from "@/lib/schemas/video"
import { hasSuperAdmin } from "@/lib/setup"
import { Permission } from "@/lib/permission-map"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:placeholder")

/**
 * Stores the shared placeholder thumbnail image (up to 1.5 MB). Allowed without auth while initial setup is open;
 * afterwards requires `Permission.VIDEO_CREATE` and is a no-op if the placeholder already exists.
 */
export async function savePlaceholderThumbnail(formData: FormData) {
    const { t } = await getServerTranslations()
    const setupOpen = !(await hasSuperAdmin())
    if (!setupOpen) {
        const { allowed } = await requirePermission(Permission.VIDEO_CREATE)
        if (!allowed) return { error: t("server.placeholder.noPermission") }
        if (await placeholderThumbnailExists()) return { ok: true as const }
    }

    const file = formData.get("thumbnail")
    if (!isUploadedFile(file)) return { error: t("server.placeholder.missing") }
    if (file.size <= 0 || file.size > 1_500_000) return { error: t("server.placeholder.invalid") }

    try {
        await storePlaceholderThumbnail(Buffer.from(await file.arrayBuffer()), setupOpen)
    } catch (error) {
        log.error("Could not store the placeholder thumbnail", { err: error })
        return { error: t("server.placeholder.storeFailed") }
    }

    return { ok: true as const }
}
