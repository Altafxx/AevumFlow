import { describe, expect, it } from "vitest"
import { activeKeyCount, defaultExpiryDate, expiryLabel, formatWhen, isExpired, toApiKeyWriteInput } from "@/components/api-keys/api-key-helpers"
import type { Translate } from "@/lib/i18n/translator"

const t: Translate = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key)
const NOW = Date.parse("2026-06-15T12:00:00.000Z")

describe("isExpired", () => {
    it("treats a missing expiry as never expired", () => {
        expect(isExpired({ expiresAt: null }, NOW)).toBe(false)
    })

    it("is expired at or after the expiry instant", () => {
        expect(isExpired({ expiresAt: "2026-06-15T12:00:00.000Z" }, NOW)).toBe(true)
        expect(isExpired({ expiresAt: "2026-06-14T00:00:00.000Z" }, NOW)).toBe(true)
        expect(isExpired({ expiresAt: "2026-06-16T00:00:00.000Z" }, NOW)).toBe(false)
    })
})

describe("activeKeyCount", () => {
    it("counts only keys that have not expired", () => {
        const keys = [
            { expiresAt: null },
            { expiresAt: "2026-06-01T00:00:00.000Z" },
            { expiresAt: "2026-07-01T00:00:00.000Z" },
        ]
        expect(activeKeyCount(keys, NOW)).toBe(2)
    })
})

describe("formatWhen", () => {
    it("returns the never label for null", () => {
        expect(formatWhen(null, t, "en")).toBe("workspace.keys.never")
    })

    it("formats a timestamp as a medium date in the locale", () => {
        const iso = "2026-06-15T12:00:00.000Z"
        expect(formatWhen(iso, t, "en")).toBe(new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(iso)))
    })
})

describe("expiryLabel", () => {
    it("labels keys without an expiry as never expiring", () => {
        expect(expiryLabel({ expiresAt: null }, t, "en")).toBe("workspace.keys.neverExpires")
    })

    it("labels past and future expiries differently", () => {
        expect(expiryLabel({ expiresAt: "2000-01-01T00:00:00.000Z" }, t, "en")).toMatch(/^workspace\.keys\.expired /)
        expect(expiryLabel({ expiresAt: "2999-01-01T00:00:00.000Z" }, t, "en")).toMatch(/^workspace\.keys\.expires /)
    })
})

describe("toApiKeyWriteInput", () => {
    it("disables expiry when there is no expiry date", () => {
        expect(toApiKeyWriteInput({ expiresAt: null, allowedOrigin: null })).toEqual({ disableExpiry: true, expiresAt: null, allowedOrigin: null })
    })

    it("sends the expiry as an ISO string and keeps the origin", () => {
        const expiresAt = new Date("2026-09-15T15:59:59.999Z")
        expect(toApiKeyWriteInput({ expiresAt, allowedOrigin: "https://example.com" })).toEqual({
            disableExpiry: false,
            expiresAt: "2026-09-15T15:59:59.999Z",
            allowedOrigin: "https://example.com",
        })
    })
})

describe("defaultExpiryDate", () => {
    it("returns a YYYY-MM-DD date input value", () => {
        expect(defaultExpiryDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })
})
