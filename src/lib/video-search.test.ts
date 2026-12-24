import { describe, expect, it } from "vitest"
import {
    hasVideoSearch,
    MAX_SEARCH_LENGTH,
    parseVideoSearch,
    parseVideoSearchQuery,
    videoSearchHref,
    videoSearchQuery,
    videoSearchWhere,
} from "@/lib/video-search"

describe("parseVideoSearch", () => {
    it("splits plain words from #tags and merges ?tag= values", () => {
        const search = parseVideoSearch({ q: "  Sunset beach #Travel #bad! sunset ", tag: ["food", "#travel", "no spaces"] })
        expect(search).toMatchObject({
            q: "Sunset beach #Travel #bad! sunset",
            words: ["Sunset", "beach", "sunset"],
            tags: ["travel", "food"],
            tagParams: ["food", "travel"],
        })
        expect(hasVideoSearch(search)).toBe(true)
    })

    it("splits words on % and _ so they never reach LIKE as wildcards", () => {
        expect(parseVideoSearch({ q: "50% golden_hour %_" }).words).toEqual(["50", "golden", "hour"])
        expect(hasVideoSearch(parseVideoSearch({ q: "% _" }))).toBe(false)
    })

    it("treats an empty or missing query as no search", () => {
        expect(hasVideoSearch(parseVideoSearch({}))).toBe(false)
        expect(hasVideoSearch(parseVideoSearch({ q: "   ", from: "nope" }))).toBe(false)
        expect(parseVideoSearchQuery(42)).toEqual(parseVideoSearch({}))
    })

    it("caps the query length", () => {
        expect(parseVideoSearch({ q: "a".repeat(MAX_SEARCH_LENGTH + 50) }).q).toHaveLength(MAX_SEARCH_LENGTH)
    })

    it("keeps only real calendar days, swaps a reversed range, and reads tz only with a date", () => {
        expect(parseVideoSearch({ from: "2026-02-30", to: "2026-13-01" })).toMatchObject({ from: null, to: null, tz: 0 })
        expect(parseVideoSearch({ from: "2026-12-25", to: "2026-12-01", tz: "-480" })).toMatchObject({
            from: "2026-12-01",
            to: "2026-12-25",
            tz: -480,
        })
        expect(parseVideoSearch({ q: "x", tz: "-480" }).tz).toBe(0)
        expect(parseVideoSearch({ from: "2026-12-25", tz: "9999" }).tz).toBe(0)
    })
})

describe("videoSearchWhere", () => {
    it("returns an empty filter when there is nothing to search", () => {
        expect(videoSearchWhere(parseVideoSearch({}))).toEqual({})
    })

    it("ANDs each word, each tag, and the local-day range", () => {
        const where = videoSearchWhere(parseVideoSearch({ q: "beach #travel", from: "2026-12-25", to: "2026-12-25", tz: "-480" }))
        expect(where).toEqual({
            AND: [
                { OR: [{ title: { contains: "beach" } }, { description: { contains: "beach" } }] },
                { tags: { some: { tag: { name: "travel" } } } },
                { createdAt: { gte: new Date("2026-12-24T16:00:00Z"), lt: new Date("2026-12-25T16:00:00Z") } },
            ],
        })
    })

    it("matches uploader fields only when asked", () => {
        const search = parseVideoSearch({ q: "alice" })
        expect(JSON.stringify(videoSearchWhere(search))).not.toContain("owner")
        expect(JSON.stringify(videoSearchWhere(search, { includeOwner: true }))).toContain("owner")
    })
})

describe("videoSearchQuery and videoSearchHref", () => {
    it("round-trips a search and leaves out page 1", () => {
        const search = parseVideoSearch({ q: "beach #travel", tag: "food", from: "2026-12-01", tz: "-480", page: "3" })
        const query = videoSearchQuery(search)
        expect(parseVideoSearch(new URLSearchParams(query))).toEqual(search)
        expect(videoSearchHref("/explore", search, 1)).toBe(`/explore?${query}`)
        expect(videoSearchHref("/explore", search, 2)).toBe(`/explore?${query}&page=2`)
    })

    it("keeps the plain paged links when there is no search", () => {
        const none = parseVideoSearch({})
        expect(videoSearchHref("/home", none, 1)).toBe("/home")
        expect(videoSearchHref("/home", none, 2)).toBe("/home?page=2")
    })
})
