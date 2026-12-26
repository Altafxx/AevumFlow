import { NextResponse } from "next/server"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"
import { isAllowedRequestOrigin } from "@/lib/request-origin"
import { getSiteSettings } from "@/lib/site-settings"
import { mbToBytes } from "@/lib/upload-limit"
import { discardIncomingUpload, firstField, readVideoUpload, UploadTooLargeError } from "@/lib/upload-stream"
import { resolveUploader, storeVideoUpload } from "@/lib/video-upload"
import type { VideoVisibility } from "@/lib/video-visibility"

const log = createLogger("api:upload")

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024

/**
 * Accepts a multipart video upload from `/upload`. The origin, uploader, and declared `Content-Length`
 * (against the admin max upload size) are checked before any of the body is read. The body is streamed to disk, not buffered.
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

    let upload
    try {
        upload = await readVideoUpload(request, mbToBytes(maxUploadSizeMb))
    } catch (error) {
        if (error instanceof UploadTooLargeError) {
            return NextResponse.json({ error: t("form.videoSize", { size: maxUploadSizeMb }) }, { status: 413 })
        }
        log.warn("Could not read the upload form", { err: error })
        return NextResponse.json({ error: t("server.video.uploadUnreadable") }, { status: 400 })
    }

    try {
        const result = await storeVideoUpload({
            title: firstField(upload, "title") ?? "",
            file: upload.file,
            description: firstField(upload, "description"),
            folderID: firstField(upload, "folder") || undefined,
            visibility: firstField(upload, "visibility") as VideoVisibility | undefined,
            allowedUsers: upload.fields.allowedUsers ?? [],
            tags: firstField(upload, "tags"),
        })
        if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 })
        return NextResponse.json({ message: result.message, publicId: result.video.publicId })
    } finally {
        await discardIncomingUpload(upload.file)
    }
}
