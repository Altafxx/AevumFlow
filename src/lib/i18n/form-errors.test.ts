import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { localizeFormError } from "./form-errors"
import { passwordChangeSchema, usernameSchema } from "@/lib/schemas/account"
import { readApiKeyWrite } from "@/lib/schemas/api-key"
import { zodError } from "@/lib/schemas/result"
import { createUploadFileSchema } from "@/lib/schemas/video"

const SCHEMA_FILES = ["account.ts", "api-key.ts", "video.ts", "result.ts"]

/** Collects the quoted English rule messages written in the shared schema files. */
function schemaMessages() {
    return SCHEMA_FILES.flatMap((file) => {
        const source = readFileSync(join(__dirname, "..", "schemas", file), "utf8")
        return [...source.matchAll(/"([A-Z][a-z]+ [^"]*)"/g)].map((match) => match[1])
    })
}

describe("localizeFormError", () => {
    it("has a BM translation for every message in the shared schemas", () => {
        const messages = schemaMessages()
        expect(messages.length).toBeGreaterThan(25)
        for (const message of messages) {
            expect(localizeFormError(message, "ms"), message).not.toBe(message)
        }
    })

    it("keeps English unchanged and leaves unknown messages alone", () => {
        expect(localizeFormError("Passwords do not match", "en")).toBe("Passwords do not match")
        expect(localizeFormError("Something unexpected", "ms")).toBe("Something unexpected")
    })

    it("fills values in templated messages", () => {
        expect(localizeFormError("Video size must be less than 250MB.", "ms")).toBe("Saiz video mestilah kurang daripada 250MB.")
    })

    it("translates zod results and API key validation by locale", () => {
        const mismatch = passwordChangeSchema.safeParse({ password: "longenough", confirmation: "different" })
        expect(mismatch.success).toBe(false)
        if (!mismatch.success) {
            expect(zodError(mismatch.error)).toBe("Passwords do not match")
            expect(zodError(mismatch.error, "ms")).toBe("Kata laluan tidak sepadan")
        }

        const username = usernameSchema.safeParse("a")
        if (!username.success) expect(zodError(username.error, "ms")).toBe("Nama pengguna mestilah 3 hingga 36 aksara")

        const file = new File([new Uint8Array(2 * 1024 * 1024)], "big.mp4", { type: "video/mp4" })
        const tooBig = createUploadFileSchema(1).safeParse(file)
        if (!tooBig.success) expect(zodError(tooBig.error, "ms")).toBe("Saiz video mestilah kurang daripada 1MB.")

        expect(readApiKeyWrite("", { disableExpiry: true })).toEqual({ error: "Enter a name for this key" })
        expect(readApiKeyWrite("Key", { allowedOrigin: "ftp://x" }, undefined, "ms")).toEqual({
            error: "Masukkan asal http(s) yang sah, seperti https://example.com",
        })
    })
})
