import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

const dbMock = vi.hoisted(() => ({ video: { updateMany: vi.fn(async () => ({ count: 1 })) } }))

vi.mock("@/lib/db-client", () => ({ db: dbMock }))

let root: string
let files: typeof import("./video-preview-files")
let usage: typeof import("./storage-usage")
let release: typeof import("./folder-release")

beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "aevumflow-files-"))
    vi.spyOn(process, "cwd").mockReturnValue(root)
    files = await import("./video-preview-files")
    usage = await import("./storage-usage")
    release = await import("./folder-release")
})

afterAll(() => {
    vi.restoreAllMocks()
    rmSync(root, { recursive: true, force: true })
})

function put(relative: string, bytes: number) {
    const target = join(root, relative)
    mkdirSync(join(target, ".."), { recursive: true })
    writeFileSync(target, Buffer.alloc(bytes))
}

describe("video preview file paths", () => {
    it("reads the storage key only from a master playlist path", () => {
        expect(files.videoStorageKey("/video/ws/folder/vid.json/master.m3u8")).toBe("ws/folder/vid")
        expect(files.videoStorageKey("/video/ws/vid.json/master.m3u8")).toBe("ws/vid")
        expect(files.videoStorageKey("/video/ws/vid.json/index.m3u8")).toBeNull()
        expect(files.videoStorageKey("ws/vid")).toBeNull()
    })

    it("builds preview paths from the last segment", () => {
        expect(files.previewMediaId("ws/folder/vid")).toBe("vid")
        expect(files.previewMediaId("ws/")).toBeNull()
        expect(files.previewGifFile("ws/folder/vid")).toBe(join(root, "data", "previews", "vid.gif"))
        expect(files.previewVideoFile("ws/vid")).toBe(join(root, "data", "vod", "ws", "vid", "preview.mp4"))
    })

    it("reports which hover media exist", async () => {
        const path = "/video/ws-h/vid-h.json/master.m3u8"
        expect(await files.hoverMediaAvailable(path)).toEqual({ gif: false, video: false })
        put("data/previews/vid-h.gif", 3)
        expect(await files.hoverMediaAvailable(path)).toEqual({ gif: true, video: false })
        put("data/vod/ws-h/vid-h/preview.mp4", 3)
        expect(await files.hoverMediaAvailable(path)).toEqual({ gif: true, video: true })
        expect(await files.hoverMediaAvailable("/bad")).toEqual({ gif: false, video: false })
    })
})

describe("storage usage", () => {
    it("sums vod files, the manifest and the preview GIF", async () => {
        put("data/vod/ws-s/folder/vid-s/360p.mp4", 100)
        put("data/vod/ws-s/folder/vid-s/nested/240p.mp4", 50)
        put("data/json/ws-s/folder/vid-s.json", 7)
        put("data/previews/vid-s.gif", 3)
        expect(await usage.videoStorageBytes("/video/ws-s/folder/vid-s.json/master.m3u8")).toBe(160)
    })

    it("returns 0 for missing files or an unreadable path", async () => {
        expect(await usage.videoStorageBytes("/video/ws-s/none.json/master.m3u8")).toBe(0)
        expect(await usage.videoStorageBytes("not-a-path")).toBe(0)
    })

    it("uses cached bytes and measures and caches only the videos without a value", async () => {
        put("data/vod/ws-m/a/file", 10)
        put("data/vod/ws-m/c/file", 99)
        const map = await usage.cachedVideoStorageMap([
            { id: 1, path: "/video/ws-m/a.json/master.m3u8", storageBytes: null },
            { id: 2, path: "/video/ws-m/b.json/master.m3u8", storageBytes: null },
            { id: 3, path: "/video/ws-m/c.json/master.m3u8", storageBytes: 5 },
        ])
        expect(map.get(1)).toBe(10)
        expect(map.get(2)).toBe(0)
        expect(map.get(3)).toBe(5)
        expect(dbMock.video.updateMany).toHaveBeenCalledWith({
            where: { id: 1, storageBytes: null },
            data: { storageBytes: 10 },
        })
        expect(dbMock.video.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: 3, storageBytes: null } }))
    })
})

describe("removeStoredVideo", () => {
    it("removes the vod directory, manifest and GIF", async () => {
        put("data/vod/ws-r/vid-r/360p.mp4", 1)
        put("data/json/ws-r/vid-r.json", 1)
        put("data/previews/vid-r.gif", 1)
        await release.removeStoredVideo("/video/ws-r/vid-r.json/master.m3u8")
        expect(existsSync(join(root, "data/vod/ws-r/vid-r"))).toBe(false)
        expect(existsSync(join(root, "data/json/ws-r/vid-r.json"))).toBe(false)
        expect(existsSync(join(root, "data/previews/vid-r.gif"))).toBe(false)
    })

    it("refuses paths that climb out of the data directory", async () => {
        put("data/keep/important.txt", 1)
        put("data/vod/ws-x/keep.txt", 1)
        await release.removeStoredVideo("/video/../keep.json/master.m3u8")
        await release.removeStoredVideo("/video/ws-x/../../keep.json/master.m3u8")
        expect(existsSync(join(root, "data/keep/important.txt"))).toBe(true)
        expect(existsSync(join(root, "data/vod/ws-x/keep.txt"))).toBe(true)
    })
})
