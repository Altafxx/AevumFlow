import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import securityHeaders, { SECURITY_HEADERS } from "@/lib/next-config/security-headers"

describe("security headers", () => {
    it("applies nosniff, referrer, frame, and permissions headers to every route", async () => {
        expect(await securityHeaders()).toEqual([{
            source: "/:path*",
            headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
            ],
        }])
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
