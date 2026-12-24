import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { accountNameSchema, accountProfileSchema, emailSchema, passwordChangeSchema, registerSchema } from "./account"
import { readApiKeyWrite } from "./api-key"
import { zodError } from "./result"
import { adminVideoSchema, createUploadFormSchema, isUploadedFile, ownerVideoSchema, uploadDetailsSchema, uploadFileSchema } from "./video"
import { VideoVisibility } from "@/lib/video-visibility"

const NOW = new Date("2026-12-21T12:00:00.000Z")

function fakeFile(overrides: Partial<{ name: string; size: number; type: string }> = {}) {
    return {
        name: "clip.mp4",
        size: 1024,
        type: "video/mp4",
        arrayBuffer: async () => new ArrayBuffer(0),
        ...overrides,
    }
}

function firstError(result: { success: boolean; error?: z.ZodError }) {
    return result.success ? null : zodError(result.error!)
}

describe("zodError", () => {
    it("returns the first issue message", () => {
        const result = z.object({ a: z.string().min(2, "too short"), b: z.string().min(2, "also short") }).safeParse({ a: "", b: "" })
        expect(firstError(result)).toBe("too short")
    })
})

describe("account schemas", () => {
    it("trims and lowercases email, and rejects malformed addresses", () => {
        expect(emailSchema.parse("  Person@Example.COM ")).toBe("person@example.com")
        expect(emailSchema.safeParse("no-at-sign").success).toBe(false)
        expect(emailSchema.safeParse("a@b").success).toBe(false)
        expect(emailSchema.safeParse(`${"a".repeat(250)}@x.co`).success).toBe(false)
    })

    it("requires a 1 to 80 character name", () => {
        expect(accountNameSchema.safeParse("   ").success).toBe(false)
        expect(accountNameSchema.safeParse("a".repeat(81)).success).toBe(false)
        expect(accountNameSchema.parse("  Ada ")).toBe("Ada")
        expect(accountProfileSchema.parse({ name: "Ada", email: "ADA@x.io" })).toEqual({ name: "Ada", email: "ada@x.io" })
    })

    it("validates registration input", () => {
        expect(registerSchema.safeParse({ name: "", email: "a@b.co", password: "x" }).success).toBe(false)
        expect(registerSchema.safeParse({ name: "A", email: "a@b.co", password: "" }).success).toBe(false)
        expect(registerSchema.parse({ name: " A ", email: "A@B.co", password: "x" })).toEqual({ name: "A", email: "a@b.co", password: "x" })
    })

    it("checks password match and an 8 to 72 character length", () => {
        expect(firstError(passwordChangeSchema.safeParse({ password: "abcdefgh", confirmation: "abcdefgX" }))).toBe("Passwords do not match")
        expect(firstError(passwordChangeSchema.safeParse({ password: "short", confirmation: "short" }))).toBe("Password must be at least 8 characters")
        const long = "a".repeat(73)
        expect(firstError(passwordChangeSchema.safeParse({ password: long, confirmation: long }))).toBe("Password must be 72 characters or less")
        expect(passwordChangeSchema.safeParse({ password: "abcdefgh", confirmation: "abcdefgh" }).success).toBe(true)
    })
})

describe("readApiKeyWrite", () => {
    it("validates the key name", () => {
        expect(readApiKeyWrite("  ", undefined, NOW)).toEqual({ error: "Enter a name for this key" })
        expect(readApiKeyWrite("a".repeat(61), undefined, NOW)).toEqual({ error: "Name must be 60 characters or fewer" })
        expect(readApiKeyWrite("line\nbreak", undefined, NOW)).toEqual({ error: "Name cannot include line breaks" })
    })

    it("defaults to 3 calendar months when no expiry is given", () => {
        expect(readApiKeyWrite(" CI ", undefined, NOW)).toEqual({ name: "CI", expiresAt: new Date("2027-03-21T12:00:00.000Z"), allowedOrigin: null })
        expect(readApiKeyWrite("CI", {}, NOW)).toEqual({ name: "CI", expiresAt: new Date("2027-03-21T12:00:00.000Z"), allowedOrigin: null })
    })

    it("supports the legacy boolean form", () => {
        expect(readApiKeyWrite("CI", true, NOW)).toEqual({ name: "CI", expiresAt: null, allowedOrigin: null })
        expect(readApiKeyWrite("CI", false, NOW)).toEqual({ name: "CI", expiresAt: new Date("2027-03-21T12:00:00.000Z"), allowedOrigin: null })
    })

    it("stores null when expiry is turned off", () => {
        expect(readApiKeyWrite("CI", { disableExpiry: true, expiresAt: "2020-01-01" }, NOW)).toEqual({ name: "CI", expiresAt: null, allowedOrigin: null })
    })

    it("asks for a date when expiry is on but the date is cleared", () => {
        expect(readApiKeyWrite("CI", { expiresAt: null }, NOW)).toEqual({ error: "Choose an expiry date" })
    })

    it("requires a valid future date within 10 years", () => {
        expect(readApiKeyWrite("CI", { expiresAt: "nope" }, NOW)).toEqual({ error: "Choose a valid expiry date" })
        expect(readApiKeyWrite("CI", { expiresAt: NOW.toISOString() }, NOW)).toEqual({ error: "Choose an expiry date in the future" })
        expect(readApiKeyWrite("CI", { expiresAt: "2036-12-21T12:00:01.000Z" }, NOW)).toEqual({ error: "Expiry must be within 10 years" })
        expect(readApiKeyWrite("CI", { expiresAt: "2036-12-21T12:00:00.000Z" }, NOW)).toEqual({ name: "CI", expiresAt: new Date("2036-12-21T12:00:00.000Z"), allowedOrigin: null })
    })

    it("normalizes optional allowedOrigin and rejects invalid origins", () => {
        expect(readApiKeyWrite("CI", { disableExpiry: true, allowedOrigin: " https://app.example.com/watch " }, NOW)).toEqual({
            name: "CI",
            expiresAt: null,
            allowedOrigin: "https://app.example.com",
        })
        expect(readApiKeyWrite("CI", { disableExpiry: true, allowedOrigin: "ftp://example.com" }, NOW)).toEqual({
            error: "Enter a valid http(s) origin, like https://example.com",
        })
    })
})

describe("video schemas", () => {
    it("recognizes uploaded file shapes", () => {
        expect(isUploadedFile(fakeFile())).toBe(true)
        expect(isUploadedFile(null)).toBe(false)
        expect(isUploadedFile({ name: "x", size: Number.NaN, type: "video/mp4", arrayBuffer: () => null })).toBe(false)
        expect(isUploadedFile({ name: "x", size: 1, type: "video/mp4" })).toBe(false)
    })

    it("accepts only non-empty video files up to 100MB", () => {
        expect(firstError(uploadFileSchema.safeParse("not a file"))).toBe("Please upload a video.")
        expect(firstError(uploadFileSchema.safeParse(fakeFile({ size: 0 })))).toBe("Please upload at least one video.")
        expect(firstError(uploadFileSchema.safeParse(fakeFile({ type: "image/png" })))).toBe("Please upload a valid video file.")
        expect(firstError(uploadFileSchema.safeParse(fakeFile({ size: 100 * 1024 * 1024 + 1 })))).toBe("Video size must be less than 100MB.")
        expect(uploadFileSchema.safeParse(fakeFile({ size: 100 * 1024 * 1024 })).success).toBe(true)
    })

    it("requires a 2 to 50 character upload title", () => {
        expect(uploadDetailsSchema.safeParse({ title: "a" }).success).toBe(false)
        expect(uploadDetailsSchema.safeParse({ title: "a".repeat(51) }).success).toBe(false)
        expect(uploadDetailsSchema.safeParse({ title: "ok", folder: "3" }).success).toBe(true)
    })

    it("validates admin video edits", () => {
        expect(adminVideoSchema.safeParse({ title: " a ", description: "", visibility: VideoVisibility.PUBLIC }).success).toBe(false)
        expect(adminVideoSchema.safeParse({ title: "Title", description: "x".repeat(2001), visibility: VideoVisibility.PUBLIC }).success).toBe(false)
        expect(adminVideoSchema.safeParse({ title: "Title", description: "", visibility: "EVERYONE" }).success).toBe(false)
        expect(adminVideoSchema.parse({ title: " Title ", description: " d ", visibility: VideoVisibility.FOLDER })).toEqual({ title: "Title", description: "d", visibility: VideoVisibility.FOLDER })
    })

    it("turns a blank owner description into null", () => {
        expect(ownerVideoSchema.parse({ title: "Title", description: "   " })).toEqual({ title: "Title", description: null })
        expect(ownerVideoSchema.parse({ title: " Title " })).toEqual({ title: "Title", description: null })
        expect(ownerVideoSchema.parse({ title: "Title", description: " hi " })).toEqual({ title: "Title", description: "hi" })
    })
})

describe("upload form schema", () => {
    it("reports a missing video instead of throwing", () => {
        vi.stubGlobal("FileList", class FileList {})
        try {
            const result = createUploadFormSchema(100).safeParse({ title: "Clip", video: undefined })
            expect(result.success).toBe(false)
            if (!result.success) expect(result.error.issues.find((issue) => issue.path[0] === "video")?.message).toBe("Please upload a video.")
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
