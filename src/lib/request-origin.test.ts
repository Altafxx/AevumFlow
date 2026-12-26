import { afterEach, describe, expect, it, vi } from "vitest"
import { isAllowedRequestOrigin } from "@/lib/request-origin"

afterEach(() => {
    vi.unstubAllEnvs()
})

describe("isAllowedRequestOrigin", () => {
    it("allows requests without an Origin header and same-host origins", () => {
        expect(isAllowedRequestOrigin(new Headers({ host: "video.example.test" }))).toBe(true)
        expect(isAllowedRequestOrigin(new Headers({ host: "video.example.test", origin: "https://video.example.test" }))).toBe(true)
        expect(isAllowedRequestOrigin(new Headers({ "x-forwarded-host": "video.example.test", host: "app:3000", origin: "https://video.example.test" }))).toBe(true)
    })

    it("allows the server-action allowed origins, including wildcard subdomains", () => {
        vi.stubEnv("ALLOWED_ORIGINS", "tv.example.test,*.example.org")
        const from = (origin: string) => isAllowedRequestOrigin(new Headers({ host: "localhost", origin }))
        expect(from("http://localhost:3000")).toBe(true)
        expect(from("https://tv.example.test")).toBe(true)
        expect(from("https://media.example.org")).toBe(true)
        expect(from("https://example.org.evil.test")).toBe(false)
    })

    it("refuses other sites and opaque origins", () => {
        expect(isAllowedRequestOrigin(new Headers({ host: "localhost", origin: "https://evil.example" }))).toBe(false)
        expect(isAllowedRequestOrigin(new Headers({ host: "localhost", origin: "null" }))).toBe(false)
    })
})
