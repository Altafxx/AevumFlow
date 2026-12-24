import { describe, expect, it } from "vitest"
import { formatSize, titleFromFileName } from "@/components/upload/upload-helpers"

describe("formatSize", () => {
    it("shows whole KB below 1 MB, never less than 1 KB", () => {
        expect(formatSize(0)).toBe("1 KB")
        expect(formatSize(100)).toBe("1 KB")
        expect(formatSize(1536)).toBe("2 KB")
        expect(formatSize(1024 * 1024 - 1)).toBe("1024 KB")
    })

    it("shows MB with one decimal from 1 MB", () => {
        expect(formatSize(1024 * 1024)).toBe("1.0 MB")
        expect(formatSize(5.25 * 1024 * 1024)).toBe("5.3 MB")
    })
})

describe("titleFromFileName", () => {
    it("drops the extension and turns underscores and dashes into single spaces", () => {
        expect(titleFromFileName("my_holiday--clip.mp4")).toBe("my holiday clip")
        expect(titleFromFileName("  spaced   out .mov")).toBe("spaced out")
    })

    it("only drops the last extension", () => {
        expect(titleFromFileName("archive.v2.mkv")).toBe("archive.v2")
        expect(titleFromFileName("no-extension")).toBe("no extension")
    })

    it("caps the title at 50 characters", () => {
        expect(titleFromFileName(`${"a".repeat(80)}.mp4`)).toHaveLength(50)
    })
})
