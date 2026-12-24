import { describe, expect, it } from "vitest"
import {
    DEFAULT_ENCODE_TIMEOUT_SECONDS,
    DEFAULT_THUMBNAIL_TIMEOUT_SECONDS,
    ffmpegTimeoutSeconds,
    MAX_JOB_ATTEMPTS,
} from "@/lib/worker-limits"

describe("ffmpegTimeoutSeconds", () => {
    it("uses generous defaults when unset or blank", () => {
        expect(ffmpegTimeoutSeconds("encode", {})).toBe(DEFAULT_ENCODE_TIMEOUT_SECONDS)
        expect(ffmpegTimeoutSeconds("thumbnail", {})).toBe(DEFAULT_THUMBNAIL_TIMEOUT_SECONDS)
        expect(ffmpegTimeoutSeconds("encode", { FFMPEG_ENCODE_TIMEOUT_SECONDS: "  " })).toBe(3600)
        expect(DEFAULT_THUMBNAIL_TIMEOUT_SECONDS).toBe(300)
    })

    it("reads each kind from its own variable", () => {
        const env = { FFMPEG_ENCODE_TIMEOUT_SECONDS: "7200", FFMPEG_THUMBNAIL_TIMEOUT_SECONDS: " 60 " }
        expect(ffmpegTimeoutSeconds("encode", env)).toBe(7200)
        expect(ffmpegTimeoutSeconds("thumbnail", env)).toBe(60)
    })

    it("falls back on zero, negative, fractional, or non-numeric values", () => {
        for (const value of ["0", "-5", "1.5", "abc", "10s"]) {
            expect(ffmpegTimeoutSeconds("encode", { FFMPEG_ENCODE_TIMEOUT_SECONDS: value })).toBe(DEFAULT_ENCODE_TIMEOUT_SECONDS)
            expect(ffmpegTimeoutSeconds("thumbnail", { FFMPEG_THUMBNAIL_TIMEOUT_SECONDS: value })).toBe(DEFAULT_THUMBNAIL_TIMEOUT_SECONDS)
        }
    })

    it("caps job attempts at three", () => {
        expect(MAX_JOB_ATTEMPTS).toBe(3)
    })
})
