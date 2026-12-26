import { ROUTES } from "@/lib/routes"
import type { VideoVisibility } from "@/lib/video-visibility"

export type VideoUploadFields = {
    title: string
    video: File
    description?: string
    folder?: string
    visibility: VideoVisibility
    allowedUsers: string[]
    tags?: string
}

/** Builds the multipart body the `/api/upload` route reads. */
export function videoUploadForm(fields: VideoUploadFields) {
    const form = new FormData()
    form.set("title", fields.title)
    form.set("video", fields.video)
    if (fields.description !== undefined) form.set("description", fields.description)
    if (fields.folder) form.set("folder", fields.folder)
    form.set("visibility", fields.visibility)
    for (const userId of fields.allowedUsers) form.append("allowedUsers", userId)
    if (fields.tags !== undefined) form.set("tags", fields.tags)
    return form
}

/** Posts a video to `/api/upload`, returning its `{ error }` or `{ message }` reply; a non-JSON reply (such as a proxy 413 page) becomes `statusError(status)`. */
export async function postVideoUpload(
    fields: VideoUploadFields,
    statusError: (status: number) => string,
): Promise<{ error: string } | { message: string }> {
    const response = await fetch(ROUTES.uploadApi, { method: "POST", body: videoUploadForm(fields) })
    const reply: unknown = await response.json().catch(() => null)
    if (reply && typeof reply === "object") {
        if ("error" in reply && typeof reply.error === "string") return { error: reply.error }
        if (response.ok && "message" in reply && typeof reply.message === "string") return { message: reply.message }
    }
    return { error: statusError(response.status) }
}
