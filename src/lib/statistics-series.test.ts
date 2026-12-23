import { describe, expect, it } from "vitest"
import { storageShares, weeklyUploads } from "./statistics-series"

describe("weeklyUploads", () => {
    // Wednesday 23 Dec 2026, 14:00 UTC. Its week starts Monday 21 Dec.
    const now = Date.UTC(2026, 11, 23, 14)

    it("returns one bucket per week, oldest first, ending with the current week", () => {
        const weeks = weeklyUploads([], now, 4)
        expect(weeks.map((week) => week.weekStart)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"])
        expect(weeks.every((week) => week.uploads === 0)).toBe(true)
    })

    it("counts uploads into Monday-start UTC weeks and ignores older ones", () => {
        const weeks = weeklyUploads([
            "2026-12-21T00:00:00.000Z",
            "2026-12-23T09:00:00.000Z",
            "2026-12-20T23:59:59.000Z",
            "2026-12-14T00:00:00.000Z",
            "2026-11-29T23:59:59.000Z",
            "not a date",
        ], now, 4)
        expect(weeks.map((week) => week.uploads)).toEqual([0, 0, 2, 2])
    })
})

describe("storageShares", () => {
    it("sums bytes per label, largest first, and drops empty labels", () => {
        const shares = storageShares([
            { label: "A", bytes: 100 },
            { label: "B", bytes: 300 },
            { label: "A", bytes: 100 },
            { label: "C", bytes: 0 },
        ])
        expect(shares).toEqual([
            { label: "B", bytes: 300, share: 0.6, isOther: false },
            { label: "A", bytes: 200, share: 0.4, isOther: false },
        ])
    })

    it("folds everything past the limit into one entry", () => {
        const shares = storageShares([
            { label: "A", bytes: 50 },
            { label: "B", bytes: 20 },
            { label: "C", bytes: 15 },
            { label: "D", bytes: 10 },
            { label: "E", bytes: 5 },
        ], 3)
        expect(shares.map((share) => [share.label, share.bytes, share.isOther])).toEqual([
            ["A", 50, false],
            ["B", 20, false],
            ["Everything else", 30, true],
        ])
    })

    it("returns nothing when there is no storage", () => {
        expect(storageShares([{ label: "A", bytes: 0 }])).toEqual([])
    })
})
