import { describe, expect, it } from "vitest"
import { isUserBanned, parseBanDuration } from "./user-ban"

describe("isUserBanned", () => {
    const now = new Date("2026-12-24T12:00:00Z")

    it("returns false when bannedAt is null or user is missing", () => {
        expect(isUserBanned(null, now)).toBe(false)
        expect(isUserBanned({ bannedAt: null, banExpiresAt: null }, now)).toBe(false)
    })

    it("returns true for permanent bans", () => {
        expect(isUserBanned({ bannedAt: new Date("2026-12-24T11:00:00Z"), banExpiresAt: null }, now)).toBe(true)
    })

    it("returns true for active temporary bans and false once expired", () => {
        expect(
            isUserBanned(
                { bannedAt: new Date("2026-12-24T11:00:00Z"), banExpiresAt: new Date("2026-12-24T13:00:00Z") },
                now,
            ),
        ).toBe(true)
        expect(
            isUserBanned(
                { bannedAt: new Date("2026-12-24T10:00:00Z"), banExpiresAt: new Date("2026-12-24T12:00:00Z") },
                now,
            ),
        ).toBe(false)
        expect(
            isUserBanned(
                { bannedAt: new Date("2026-12-24T10:00:00Z"), banExpiresAt: new Date("2026-12-24T11:00:00Z") },
                now,
            ),
        ).toBe(false)
    })
})

describe("parseBanDuration", () => {
    const now = new Date("2026-12-24T12:00:00Z")

    it("defaults to permanent (null expiry)", () => {
        expect(parseBanDuration(undefined, now)).toEqual({ expiresAt: null })
        expect(parseBanDuration("permanent", now)).toEqual({ expiresAt: null })
    })

    it("computes future expiry for temporary presets", () => {
        expect(parseBanDuration("1h", now)).toEqual({ expiresAt: new Date("2026-12-24T13:00:00Z") })
        expect(parseBanDuration("24h", now)).toEqual({ expiresAt: new Date("2026-12-25T12:00:00Z") })
        expect(parseBanDuration("7d", now)).toEqual({ expiresAt: new Date("2026-12-31T12:00:00Z") })
        expect(parseBanDuration("30d", now)).toEqual({ expiresAt: new Date("2027-01-23T12:00:00Z") })
    })

    it("rejects unknown durations", () => {
        expect(parseBanDuration("2w", now)).toEqual({ error: "Unknown ban duration" })
    })
})
