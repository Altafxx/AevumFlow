import { z } from "zod"
import { DEFAULT_MAX_UPLOAD_SIZE_MB, mbToBytes } from "@/lib/upload-limit"
import { VIDEO_VISIBILITIES } from "@/lib/video-visibility"

/** Whether a value is a `File`, or a File-like object (name, size, type, arrayBuffer) on runtimes without a global `File`. */
export function isUploadedFile(value: unknown): value is File {
    if (typeof File === "function" && value instanceof File) return true
    if (typeof value !== "object" || value === null) return false

    const candidate = value as { name?: unknown; size?: unknown; type?: unknown; arrayBuffer?: unknown }
    return typeof candidate.name === "string"
        && typeof candidate.size === "number"
        && Number.isFinite(candidate.size)
        && typeof candidate.type === "string"
        && typeof candidate.arrayBuffer === "function"
}

export const uploadDetailsSchema = z.object({
    title: z.string().min(2, "Title must be 2 to 50 characters").max(50, "Title must be 2 to 50 characters"),
    description: z.string().optional(),
    tags: z.string().optional(),
    folder: z.string().optional(),
})

/** Server-side schema for an uploaded video file: non-empty, a `video/*` type, and within the configured max upload size. */
export function createUploadFileSchema(maxUploadSizeMb = DEFAULT_MAX_UPLOAD_SIZE_MB) {
    const maxBytes = mbToBytes(maxUploadSizeMb)
    return z.custom<File>(isUploadedFile, {
        message: "Please upload a video.",
    })
        .refine((file) => file.size > 0, "Please upload at least one video.")
        .refine((file) => file.type.startsWith("video/"), "Please upload a valid video file.")
        .refine((file) => file.size <= maxBytes, `Video size must be less than ${maxUploadSizeMb}MB.`)
}

export const uploadFileSchema = createUploadFileSchema(DEFAULT_MAX_UPLOAD_SIZE_MB)

/** Client upload form schema: upload details plus a `FileList` whose first file is a video within the max upload size. */
export function createUploadFormSchema(maxUploadSizeMb = DEFAULT_MAX_UPLOAD_SIZE_MB) {
    const maxBytes = mbToBytes(maxUploadSizeMb)
    return uploadDetailsSchema.extend({
        video: z.any()
            .refine((files) => files instanceof FileList, { message: "Please upload a video." })
            .refine((files) => files?.length > 0, { message: "Please upload at least one video." })
            .refine((files) => files?.[0]?.type?.startsWith("video/"), { message: "Please upload a valid video file." })
            .refine((files) => files?.[0]?.size <= maxBytes, { message: `Video size must be less than ${maxUploadSizeMb}MB.` }),
    })
}

export const uploadFormSchema = createUploadFormSchema(DEFAULT_MAX_UPLOAD_SIZE_MB)

export const adminVideoSchema = z.object({
    title: z.string().trim().min(2, "Title must be 2 to 120 characters").max(120, "Title must be 2 to 120 characters"),
    description: z.string().trim().max(2000, "Description must be 2000 characters or fewer"),
    visibility: z.enum(VIDEO_VISIBILITIES, { message: "Choose who can watch this video" }),
    tags: z.string().optional(),
})

export const ownerVideoSchema = z.object({
    title: z.string().trim().min(2, "Title must be at least 2 characters"),
    description: z.string().optional().transform((value) => {
        const trimmed = value?.trim()
        return trimmed ? trimmed : null
    }),
    tags: z.string().optional(),
})
