import { mkdtemp, rm } from "fs/promises"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
    deleteAvatarFiles,
    detectAvatarFormat,
    MAX_AVATAR_BYTES,
    readAvatarFile,
    saveAvatarFile,
} from "./avatar-storage"

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00])

describe("avatar-storage", () => {
    let dir: string
    const previousDir = process.env.AVATAR_STORAGE_DIR

    beforeEach(async () => {
        dir = await mkdtemp(path.join(os.tmpdir(), "aevumflow-avatars-"))
        process.env.AVATAR_STORAGE_DIR = dir
    })

    afterEach(async () => {
        if (previousDir === undefined) {
            delete process.env.AVATAR_STORAGE_DIR
        } else {
            process.env.AVATAR_STORAGE_DIR = previousDir
        }
        await rm(dir, { recursive: true, force: true })
    })

    it("detects JPEG, PNG, WebP, and GIF magic bytes and rejects unknown data", () => {
        expect(detectAvatarFormat(PNG_BYTES)).toEqual({ ext: "png", mime: "image/png" })
        expect(detectAvatarFormat(JPEG_BYTES)).toEqual({ ext: "jpg", mime: "image/jpeg" })
        expect(detectAvatarFormat(WEBP_BYTES)).toEqual({ ext: "webp", mime: "image/webp" })
        expect(detectAvatarFormat(GIF_BYTES)).toEqual({ ext: "gif", mime: "image/gif" })
        expect(detectAvatarFormat(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBeNull()
        expect(detectAvatarFormat(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull()
    })

    it("saves, replaces, reads, and deletes avatar files", async () => {
        const savedPng = await saveAvatarFile("user_123", PNG_BYTES)
        expect(savedPng).toEqual({ ext: "png", mime: "image/png" })

        const readPng = await readAvatarFile("user_123")
        expect(readPng?.mime).toBe("image/png")
        expect(new Uint8Array(readPng!.bytes)).toEqual(PNG_BYTES)

        // Replacing with JPEG removes the old PNG so only one file remains
        await saveAvatarFile("user_123", JPEG_BYTES)
        const readJpg = await readAvatarFile("user_123")
        expect(readJpg?.mime).toBe("image/jpeg")

        await deleteAvatarFiles("user_123")
        expect(await readAvatarFile("user_123")).toBeNull()
    })

    it("rejects invalid user IDs, unsupported formats, and oversized files", async () => {
        await expect(saveAvatarFile("../escape", PNG_BYTES)).rejects.toThrow("Invalid user id")
        await expect(saveAvatarFile("user_123", new Uint8Array([]))).rejects.toThrow("empty")
        await expect(saveAvatarFile("user_123", new TextEncoder().encode("not an image at all"))).rejects.toThrow("Unsupported image format")

        const oversized = new Uint8Array(MAX_AVATAR_BYTES + 1)
        oversized.set(PNG_BYTES)
        await expect(saveAvatarFile("user_123", oversized)).rejects.toThrow("5 MB")
    })
})
