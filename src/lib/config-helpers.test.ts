import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { resolveDatabaseUrl } from "./database-url"
import { isHomeHoverPreview } from "./hover-preview"
import allowedOrigins from "./next-config/allowed-origin"
import allowedRemotePattern from "./next-config/allowed-remote-pattern"

afterEach(() => {
    vi.unstubAllEnvs()
})

describe("resolveDatabaseUrl", () => {
    it("resolves relative paths against prisma/, like Prisma 6 did", () => {
        expect(resolveDatabaseUrl("file:./data.db")).toBe(`file:${join(process.cwd(), "prisma", "data.db")}`)
        expect(resolveDatabaseUrl("file:dev.db?mode=rwc")).toBe(`file:${join(process.cwd(), "prisma", "dev.db")}`)
    })

    it("keeps absolute paths", () => {
        expect(resolveDatabaseUrl("file:/var/data/app.db")).toBe("file:/var/data/app.db")
        expect(resolveDatabaseUrl("file:///var/data/app.db")).toBe("file:/var/data/app.db")
    })
})

describe("isHomeHoverPreview", () => {
    it("accepts only known hover styles", () => {
        expect(isHomeHoverPreview("zoom")).toBe(true)
        expect(isHomeHoverPreview("gif")).toBe(true)
        expect(isHomeHoverPreview("video")).toBe(true)
        expect(isHomeHoverPreview("autoplay")).toBe(false)
    })
})

describe("allowedOrigins", () => {
    it("always includes the local origins", () => {
        vi.stubEnv("ALLOWED_ORIGINS", "")
        expect(allowedOrigins()).toEqual(["localhost:3000", "127.0.0.1:3000", "app:3000"])
    })

    it("appends configured origins", () => {
        vi.stubEnv("ALLOWED_ORIGINS", "vod.example.com,cdn.example.com")
        expect(allowedOrigins()).toEqual(["localhost:3000", "127.0.0.1:3000", "app:3000", "vod.example.com", "cdn.example.com"])
    })
})

describe("allowedRemotePattern", () => {
    it("allows the MinIO thumbnail buckets by default", () => {
        vi.stubEnv("ALLOWED_REMOTE_IMAGES", "")
        expect(allowedRemotePattern().map((pattern) => `${pattern.hostname}:${pattern.port}${pattern.pathname}`)).toEqual([
            "localhost:9000/thumbnails/**",
            "minio:9000/thumbnails/**",
        ])
    })

    it("parses configured URLs and skips invalid ones", () => {
        vi.stubEnv("ALLOWED_REMOTE_IMAGES", "https://img.example.com/thumbs, not a url ,http://cdn.example.com:8080/")
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
        const extra = allowedRemotePattern().slice(2)
        expect(extra).toEqual([
            { protocol: "https", hostname: "img.example.com", port: "", pathname: "/thumbs/**" },
            { protocol: "http", hostname: "cdn.example.com", port: "8080", pathname: "/**" },
        ])
        expect(warn).toHaveBeenCalledOnce()
    })

    it("does not double the slash when a path already ends with one", () => {
        vi.stubEnv("ALLOWED_REMOTE_IMAGES", "https://img.example.com/thumbs/")
        expect(allowedRemotePattern()[2]?.pathname).toBe("/thumbs/**")
    })
})
