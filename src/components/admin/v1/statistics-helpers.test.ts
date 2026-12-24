import { describe, expect, it } from "vitest"
import { summarizeUsage } from "./statistics-helpers"
import type { AdminApiKey, UsageVideo } from "./types"

/** Builds a usage video fixture with overrides. */
function video(overrides: Partial<UsageVideo>): UsageVideo {
    return {
        id: 1,
        publicId: "v1",
        title: "Video",
        workspaceName: "Personal",
        folderName: null,
        ownerName: null,
        viewCount: 0,
        storageBytes: 0,
        trashedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        ...overrides,
    }
}

/** Builds an API key fixture with the given use count. */
function apiKey(useCount: number): AdminApiKey {
    return {
        id: `k${useCount}`,
        name: "Key",
        prefix: "af_",
        useCount,
        lastUsedAt: null,
        expiresAt: null,
        revokedAt: null,
        ownerName: null,
    }
}

describe("summarizeUsage", () => {
    it("returns zeros for empty statistics", () => {
        expect(summarizeUsage({ videos: [], apiKeys: [] })).toEqual({
            views: 0,
            storage: 0,
            trashedBytes: 0,
            activeVideos: [],
            uses: 0,
            uploadTimes: [],
        })
    })

    it("counts trashed storage in the total and separately, and leaves trashed videos out of active ones", () => {
        const live = video({ id: 1, viewCount: 3, storageBytes: 100, createdAt: "a" })
        const trashed = video({ id: 2, viewCount: 2, storageBytes: 50, trashedAt: "2026-02-01T00:00:00.000Z", createdAt: "b" })
        const summary = summarizeUsage({ videos: [live, trashed], apiKeys: [apiKey(4), apiKey(6)] })

        expect(summary.views).toBe(5)
        expect(summary.storage).toBe(150)
        expect(summary.trashedBytes).toBe(50)
        expect(summary.activeVideos).toEqual([live])
        expect(summary.uses).toBe(10)
        expect(summary.uploadTimes).toEqual(["a", "b"])
    })
})
