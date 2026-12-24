import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { createLowestResolutionPreview, generateGifPreview, pickLowestResolutionFile } from "./thumbnail-preview"

let root: string
let placeholder: typeof import("./placeholder-thumbnail")

const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.from("VP8 data")])

beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "aevumflow-thumb-"))
    vi.spyOn(process, "cwd").mockReturnValue(root)
    placeholder = await import("./placeholder-thumbnail")
})

afterAll(() => {
    vi.restoreAllMocks()
    rmSync(root, { recursive: true, force: true })
})

describe("pickLowestResolutionFile", () => {
    it("picks the smallest known rendition and ignores raw and preview files", () => {
        expect(pickLowestResolutionFile(["720p.mp4", "360p.mp4", "raw.mp4", "preview.mp4", "1080p.mp4"])).toBe("360p.mp4")
        expect(pickLowestResolutionFile(["4k.mp4", "2k.mp4"])).toBe("2k.mp4")
        expect(pickLowestResolutionFile(["144p.mp4", "240p.mp4"])).toBe("144p.mp4")
    })

    it("falls back to raw.mp4 when no named rendition exists", () => {
        expect(pickLowestResolutionFile(["raw.mp4", "preview.mp4", "notes.txt"])).toBe("raw.mp4")
    })

    it("returns null when nothing usable exists", () => {
        expect(pickLowestResolutionFile([])).toBeNull()
        expect(pickLowestResolutionFile(["preview.mp4", "notes.txt", "999p.mp4", "360p.mov"])).toBeNull()
    })
})

describe("createLowestResolutionPreview", () => {
    function renditions(name: string) {
        const dir = join(root, name)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, "720p.mp4"), "720")
        writeFileSync(join(dir, "240p.mp4"), "240")
        return dir
    }

    it("links the lowest rendition as preview.mp4", async () => {
        const dir = renditions("link")
        const outputPath = join(dir, "preview.mp4")
        const result = await createLowestResolutionPreview({ renditionDirectory: dir, outputPath })
        expect(result).toMatchObject({ method: "symlink", resolution: "240p", sourcePath: join(dir, "240p.mp4") })
        expect(lstatSync(outputPath).isSymbolicLink()).toBe(true)
        expect(readFileSync(outputPath, "utf8")).toBe("240")
    })

    it("copies when asked and replaces an existing preview", async () => {
        const dir = renditions("copy")
        const outputPath = join(dir, "preview.mp4")
        writeFileSync(outputPath, "stale")
        const result = await createLowestResolutionPreview({ renditionDirectory: dir, outputPath, method: "copy" })
        expect(result.method).toBe("copy")
        expect(lstatSync(outputPath).isSymbolicLink()).toBe(false)
        expect(readFileSync(outputPath, "utf8")).toBe("240")
    })

    it("fails when no rendition exists", async () => {
        const dir = join(root, "empty")
        mkdirSync(dir, { recursive: true })
        await expect(createLowestResolutionPreview({ renditionDirectory: dir, outputPath: join(dir, "preview.mp4") }))
            .rejects.toThrow("No encoded resolution file found")
    })
})

describe("generateGifPreview input checks", () => {
    const base = { videoPath: "/nowhere.mp4", outputPath: join(tmpdir(), "never.gif") }

    it("rejects bad frame counts, intervals and widths before running ffmpeg", async () => {
        await expect(generateGifPreview({ ...base, frameCount: 0 })).rejects.toThrow("Frame count must be a positive integer")
        await expect(generateGifPreview({ ...base, frameCount: 1.5 })).rejects.toThrow("Frame count must be a positive integer")
        await expect(generateGifPreview({ ...base, intervalSeconds: 0 })).rejects.toThrow("Frame interval must be greater than 0")
        await expect(generateGifPreview({ ...base, width: 1 })).rejects.toThrow("Preview width must be an integer of at least 2")
    })
})

describe("placeholder thumbnail storage", () => {
    it("stores a WebP image and keeps it unless overwrite is set", async () => {
        const target = placeholder.storedPlaceholderThumbnailPath()
        expect(target).toBe(join(root, "data", "placeholder", "thumbnail.webp"))
        expect(await placeholder.placeholderThumbnailExists()).toBe(false)

        await placeholder.storePlaceholderThumbnail(WEBP, false)
        expect(readFileSync(target).equals(WEBP)).toBe(true)

        const second = Buffer.concat([WEBP, Buffer.from("v2")])
        await placeholder.storePlaceholderThumbnail(second, false)
        expect(readFileSync(target).equals(WEBP)).toBe(true)

        await placeholder.storePlaceholderThumbnail(second, true)
        expect(readFileSync(target).equals(second)).toBe(true)
    })

    it("rejects files that are neither WebP nor PNG and leaves no temp files", async () => {
        await expect(placeholder.storePlaceholderThumbnail(Buffer.from("GIF89a-not-supported"), true))
            .rejects.toThrow("Unsupported thumbnail image")
        expect(readdirSync(join(root, "data", "placeholder")).filter((name) => name.startsWith("."))).toEqual([])
    })
})
