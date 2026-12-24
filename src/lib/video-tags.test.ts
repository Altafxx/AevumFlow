import { describe, expect, it } from "vitest"
import { collectVideoTags, extractHashtags, formatTagsInput, invalidTagTokens, normalizeTag, parseTagsInput } from "./video-tags"

describe("video-tags", () => {
    it("normalizes single tags and rejects invalid ones", () => {
        expect(normalizeTag("#NextJS")).toBe("nextjs")
        expect(normalizeTag("  ##demo-2026_v1 ")).toBe("demo-2026_v1")
        expect(normalizeTag("#")).toBeNull()
        expect(normalizeTag("-leading-dash")).toBeNull()
        expect(normalizeTag("bad!tag")).toBeNull()
    })

    it("extracts #hashtags from free-form descriptions", () => {
        expect(extractHashtags("Intro to #HLS and #NextJS! (#demo)")).toEqual(["hls", "nextjs", "demo"])
        expect(extractHashtags("No hashtags here, email#notatag")).toEqual([])
    })

    it("parses space- and comma-separated tags and deduplicates", () => {
        expect(parseTagsInput("#tutorial, #Demo #TUTORIAL nextjs")).toEqual(["tutorial", "demo", "nextjs"])
    })

    it("combines explicit tags and description hashtags up to 10", () => {
        const combined = collectVideoTags("#a #b #c #d #e #f", "#g #h #i #j #k #a")
        expect(combined).toEqual(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"])
    })

    it("formats tags with leading #", () => {
        expect(formatTagsInput(["tutorial", "nextjs"])).toBe("#tutorial #nextjs")
    })

    it("reports invalid tokens and supports an uncapped count", () => {
        expect(invalidTagTokens("#ok bad!tag, # -dash #fine")).toEqual(["bad!tag", "-dash"])
        const many = Array.from({ length: 12 }, (_, index) => `#t${index}`).join(" ")
        expect(collectVideoTags(many, "")).toHaveLength(10)
        expect(collectVideoTags(many, "", Number.POSITIVE_INFINITY)).toHaveLength(12)
    })
})
