import { describe, expect, it } from "vitest"
import {
    clampMaxUploadSizeMb,
    DEFAULT_MAX_UPLOAD_SIZE_MB,
    isValidMaxUploadSizeMb,
    MAX_UPLOAD_SIZE_MB_MAX,
    MAX_UPLOAD_SIZE_MB_MIN,
    mbToBytes,
} from "./upload-limit"
import { createUploadFileSchema } from "./schemas/video"

describe("upload-limit", () => {
    it("validates and clamps upload size in MB", () => {
        expect(isValidMaxUploadSizeMb(100)).toBe(true)
        expect(isValidMaxUploadSizeMb(MAX_UPLOAD_SIZE_MB_MIN)).toBe(true)
        expect(isValidMaxUploadSizeMb(MAX_UPLOAD_SIZE_MB_MAX)).toBe(true)
        expect(isValidMaxUploadSizeMb(9)).toBe(false)
        expect(isValidMaxUploadSizeMb(8001)).toBe(false)
        expect(isValidMaxUploadSizeMb(50.5)).toBe(false)

        expect(clampMaxUploadSizeMb(5)).toBe(MAX_UPLOAD_SIZE_MB_MIN)
        expect(clampMaxUploadSizeMb(99999)).toBe(MAX_UPLOAD_SIZE_MB_MAX)
        expect(clampMaxUploadSizeMb("abc")).toBe(DEFAULT_MAX_UPLOAD_SIZE_MB)
    })

    it("enforces dynamic max upload size in createUploadFileSchema", () => {
        const schema = createUploadFileSchema(250)
        const okFile = { name: "ok.mp4", size: mbToBytes(200), type: "video/mp4", arrayBuffer: async () => new ArrayBuffer(0) }
        const tooBig = { name: "big.mp4", size: mbToBytes(251), type: "video/mp4", arrayBuffer: async () => new ArrayBuffer(0) }

        expect(schema.safeParse(okFile).success).toBe(true)
        const failed = schema.safeParse(tooBig)
        expect(failed.success).toBe(false)
        if (!failed.success) {
            expect(failed.error.issues[0]?.message).toBe("Video size must be less than 250MB.")
        }
    })
})
