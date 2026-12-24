import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import securityHeaders, { CONTENT_SECURITY_POLICY_REPORT_ONLY, SECURITY_HEADERS } from "@/lib/next-config/security-headers"

describe("security headers", () => {
    it("applies nosniff, referrer, frame, permissions, and the report-only policy to every route", async () => {
        expect(await securityHeaders()).toEqual([{
            source: "/:path*",
            headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
                { key: "Content-Security-Policy-Report-Only", value: CONTENT_SECURITY_POLICY_REPORT_ONLY },
            ],
        }])
    })

    it("uses a report-only policy with frame and object restrictions and no blocking enforcement header", async () => {
        expect(CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain("default-src 'self'")
        expect(CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain("object-src 'none'")
        expect(CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain("frame-ancestors 'none'")
        const keys = (await securityHeaders())[0].headers.map((header) => header.key)
        expect(keys).not.toContain("Content-Security-Policy")
    })

    it("allows eval for the dev server only, and never in production", async () => {
        try {
            vi.resetModules()
            vi.stubEnv("NODE_ENV", "production")
            const prod = await import("@/lib/next-config/security-headers")
            expect(prod.CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain("script-src 'self' 'unsafe-inline';")
            expect(prod.CONTENT_SECURITY_POLICY_REPORT_ONLY).not.toContain("unsafe-eval")

            vi.resetModules()
            vi.stubEnv("NODE_ENV", "development")
            const dev = await import("@/lib/next-config/security-headers")
            expect(dev.CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval';")
        } finally {
            vi.unstubAllEnvs()
            vi.resetModules()
        }
    })

    it("matches the headers nginx adds to the HLS location it serves itself", () => {
        const nginx = readFileSync(join(__dirname, "../../../docker/nginx.conf"), "utf8")
        expect(nginx).toContain("server_tokens off;")
        for (const { key, value } of SECURITY_HEADERS) {
            const quoted = value.includes(" ") ? `"${value}"` : value
            expect(nginx).toContain(`add_header ${key} ${quoted} always;`)
        }
    })
})
