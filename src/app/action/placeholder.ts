"use server"

import { requirePermission } from "@/lib/access"
import { storePlaceholderThumbnail, placeholderThumbnailExists } from "@/lib/placeholder-thumbnail"
import { isUploadedFile } from "@/lib/schemas/video"
import { hasSuperAdmin } from "@/lib/setup"
import { Permission } from "@/lib/permission-map"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:placeholder")

export async function savePlaceholderThumbnail(formData: FormData) {
    const setupOpen = !(await hasSuperAdmin())
    if (!setupOpen) {
        const { allowed } = await requirePermission(Permission.VIDEO_CREATE)
        if (!allowed) return { error: "You do not have permission to create the placeholder thumbnail" }
        if (await placeholderThumbnailExists()) return { ok: true as const }
    }

    const file = formData.get("thumbnail")
    if (!isUploadedFile(file)) return { error: "Missing thumbnail" }
    if (file.size <= 0 || file.size > 1_500_000) return { error: "Thumbnail file is invalid" }

    try {
        await storePlaceholderThumbnail(Buffer.from(await file.arrayBuffer()), setupOpen)
    } catch (error) {
        log.error("Could not store the placeholder thumbnail", { err: error })
        return { error: "Could not store the placeholder thumbnail" }
    }

    return { ok: true as const }
}
