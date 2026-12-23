import { describe, expect, it } from "vitest"
import { daysUntilPurge, isTrashExpired, TRASH_RETENTION_DAYS, trashExpiresAt } from "./trash"

describe("trash retention helpers", () => {
    const base = new Date("2026-01-01T00:00:00.000Z")

    it("computes expiry 30 days after trashedAt", () => {
        expect(TRASH_RETENTION_DAYS).toBe(30)
        expect(trashExpiresAt(base).toISOString()).toBe("2026-01-31T00:00:00.000Z")
    })

    it("counts remaining days and detects expiry", () => {
        expect(daysUntilPurge(base, base)).toBe(30)
        expect(isTrashExpired(base, base)).toBe(false)

        const day29 = new Date("2026-01-30T12:00:00.000Z")
        expect(daysUntilPurge(base, day29)).toBe(1)
        expect(isTrashExpired(base, day29)).toBe(false)

        const day30 = new Date("2026-01-31T00:00:00.000Z")
        expect(daysUntilPurge(base, day30)).toBe(0)
        expect(isTrashExpired(base, day30)).toBe(true)
    })
})
