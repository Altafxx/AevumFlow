import { NextResponse } from "next/server"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"
import { isAllowedRequestOrigin } from "@/lib/request-origin"
import { getSiteSettings } from "@/lib/site-settings"
import { mbToBytes } from "@/lib/upload-limit"
import { resolveUploader, storeVideoUpload } from "@/lib/video-upload"
import type { VideoVisibility } from "@/lib/video-visibility"

const log = createLogger("api:upload")

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024

/** Reads an optional text field from the upload form, ignoring file parts. */
function textField(form: FormData, name: string) {
    const value = form.get(name)
    return typeof value === "string" ? value : undefined
}

/**
 * Accepts a multipart video upload from `/upload`. The origin, uploader, and declared `Content-Length`
 * (against the admin max upload size) are checked before any of the body is read.
 */
export async function POST(request: Request) {
    const { t } = await getServerTranslations()
    if (!isAllowedRequestOrigin(request.headers)) {
        return NextResponse.json({ error: t("server.video.noUploadPermission") }, { status: 403 })
    }
    if (!await resolveUploader()) {
        return NextResponse.json({ error: t("server.video.noUploadPermission") }, { status: 403 })
    }

    const { maxUploadSizeMb } = await getSiteSettings()
    const length = Number(request.headers.get("content-length"))
    if (!Number.isFinite(length) || length <= 0) {
        return NextResponse.json({ error: t("server.video.uploadSizeRequired") }, { status: 411 })
    }
    if (length > mbToBytes(maxUploadSizeMb) + MULTIPART_OVERHEAD_BYTES) {
        return NextResponse.json({ error: t("form.videoSize", { size: maxUploadSizeMb }) }, { status: 413 })
    }

    let form: FormData
    try {
        form = await request.formData()
    } catch (error) {
        log.warn("Could not read the upload form", { err: error })
        return NextResponse.json({ error: t("server.video.uploadUnreadable") }, { status: 400 })
    }

    const result = await storeVideoUpload({
        title: textField(form, "title") ?? "",
        file: form.get("video"),
        description: textField(form, "description"),
        folderID: textField(form, "folder") || undefined,
        visibility: textField(form, "visibility") as VideoVisibility | undefined,
        allowedUsers: form.getAll("allowedUsers").filter((value): value is string => typeof value === "string"),
        tags: textField(form, "tags"),
    })
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ message: result.message, publicId: result.video.publicId })
}
