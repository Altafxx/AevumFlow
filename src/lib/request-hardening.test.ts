import { beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/minio-client", () => ({ minioClient: {} }))

import { internalRequestToken, isInternalRequest } from "./internal-request"
import { thumbnailBucket, thumbnailObjectName, videoThumbnailUrl } from "./thumbnail-storage"
import { viewerIp } from "./viewer-ip"

beforeAll(() => {
    process.env.NEXTAUTH_SECRET ||= "test-secret"
})

describe("viewerIp", () => {
    it("prefers the X-Real-IP that nginx sets", () => {
        expect(viewerIp(new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9")
    })

    it("ignores the client-supplied first X-Forwarded-For entry", () => {
        expect(viewerIp(new Headers({ "x-forwarded-for": "6.6.6.6, 198.51.100.4" }))).toBe("198.51.100.4")
        expect(viewerIp(new Headers({ "x-forwarded-for": "198.51.100.4" }))).toBe("198.51.100.4")
    })

    it("returns null with no address headers", () => {
        expect(viewerIp(new Headers())).toBeNull()
    })
})

describe("internal requests", () => {
    it("accepts only the derived token", () => {
        expect(isInternalRequest(internalRequestToken())).toBe(true)
        expect(isInternalRequest("nope")).toBe(false)
        expect(isInternalRequest(null)).toBe(false)
        const token = internalRequestToken()
        expect(isInternalRequest(token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"))).toBe(false)
    })
})

describe("thumbnail keys", () => {
    it("maps a stored value to its object name", () => {
        expect(thumbnailObjectName("/thumbnails/0b6c-uuid")).toBe("0b6c-uuid.webp")
    })

    it("rejects anything that is not a plain key", () => {
        for (const value of [null, "", "/thumbnails/", "/thumbnails/../x", "/thumbnails/a/b", "/other/a", "/thumbnails/a.webp"]) {
            expect(thumbnailObjectName(value), String(value)).toBeNull()
        }
    })

    it("builds the access-checked URL", () => {
        expect(videoThumbnailUrl({ publicId: "vid-uuid-7", thumbnail: "/thumbnails/abc" })).toBe("/previews/vid-uuid-7?kind=thumbnail&v=%2Fthumbnails%2Fabc")
        expect(videoThumbnailUrl({ publicId: "vid-uuid-7", thumbnail: null })).toBeNull()
    })

    it("uses MINIO_BUCKET when set and defaults to thumbnails", () => {
        const prev = process.env.MINIO_BUCKET
        try {
            delete process.env.MINIO_BUCKET
            expect(thumbnailBucket()).toBe("thumbnails")
            process.env.MINIO_BUCKET = "  aevumflow-thumbs  "
            expect(thumbnailBucket()).toBe("aevumflow-thumbs")
        } finally {
            if (prev === undefined) delete process.env.MINIO_BUCKET
            else process.env.MINIO_BUCKET = prev
        }
    })
})
