import { describe, expect, it } from "vitest"
import {
    API_KEY_EXPIRY_MONTHS,
    addCalendarMonths,
    defaultApiKeyExpiry,
    expiryInstantFromDateInput,
    isApiKeyExpired,
    toDateInputValue,
} from "./api-key-expiry"

describe("addCalendarMonths", () => {
    it("adds 3 calendar months normally", () => {
        const start = new Date("2026-01-15T10:00:00.000Z")
        expect(addCalendarMonths(start, 3).toISOString()).toBe("2026-04-15T10:00:00.000Z")
    })

    it("clamps month-end dates to the last day of the shorter target month", () => {
        const nov30 = new Date("2026-11-30T12:00:00.000Z")
        expect(addCalendarMonths(nov30, 3).toISOString()).toBe("2027-02-28T12:00:00.000Z")

        const nov30Leap = new Date("2027-11-30T12:00:00.000Z")
        expect(addCalendarMonths(nov30Leap, 3).toISOString()).toBe("2028-02-29T12:00:00.000Z")
    })

    it("defaults API key expiry to 3 calendar months", () => {
        const start = new Date("2026-05-10T00:00:00.000Z")
        expect(API_KEY_EXPIRY_MONTHS).toBe(3)
        expect(defaultApiKeyExpiry(start).toISOString()).toBe("2026-08-10T00:00:00.000Z")
    })
})

describe("isApiKeyExpired", () => {
    const now = new Date("2026-12-21T12:00:00.000Z")

    it("returns false when expiresAt is null (no expiry)", () => {
        expect(isApiKeyExpired(null, now)).toBe(false)
    })

    it("returns true when expiresAt is at or before now", () => {
        expect(isApiKeyExpired(now, now)).toBe(true)
        expect(isApiKeyExpired("2026-12-21T11:59:59.000Z", now)).toBe(true)
    })

    it("returns false when expiresAt is in the future", () => {
        expect(isApiKeyExpired("2026-12-21T12:00:01.000Z", now)).toBe(false)
    })
})

describe("expiryInstantFromDateInput & toDateInputValue", () => {
    it("returns end of the chosen local calendar day", () => {
        const iso = expiryInstantFromDateInput("2027-03-15")
        expect(iso).not.toBeNull()
        const d = new Date(iso!)
        expect(d.getFullYear()).toBe(2027)
        expect(d.getMonth()).toBe(2)
        expect(d.getDate()).toBe(15)
        expect(d.getHours()).toBe(23)
        expect(d.getMinutes()).toBe(59)
        expect(d.getSeconds()).toBe(59)
        expect(d.getMilliseconds()).toBe(999)
        expect(toDateInputValue(d)).toBe("2027-03-15")
    })

    it("rejects malformed or non-existent calendar dates", () => {
        expect(expiryInstantFromDateInput("2027-02-30")).toBeNull()
        expect(expiryInstantFromDateInput("2027-13-01")).toBeNull()
        expect(expiryInstantFromDateInput("not-a-date")).toBeNull()
        expect(expiryInstantFromDateInput("2027-3-5")).toBeNull()
    })
})
