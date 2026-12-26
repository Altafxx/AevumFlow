import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({ locale: "ms" as string | undefined }))

vi.mock("next/headers", () => ({
    cookies: async () => ({
        get: (name: string) => (name === "aevumflow_locale" && state.locale ? { value: state.locale } : undefined),
    }),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("@/lib/db-client", () => ({ db: {} }))

describe("server translations", () => {
    beforeEach(() => {
        state.locale = "ms"
    })

    it("reads the locale cookie", async () => {
        const { getServerTranslations } = await import("@/lib/i18n/server")
        const { locale, t } = await getServerTranslations()
        expect(locale).toBe("ms")
        expect(t("server.common.permissionDenied")).toBe("Kebenaran ditolak")
    })

    it("returns server action errors in Bahasa Melayu", async () => {
        const { createFolder } = await import("@/app/action/folder")
        expect(await createFolder("   ")).toEqual({ error: "Masukkan nama folder" })
    })

    it("returns lib validation errors in Bahasa Melayu", async () => {
        const { composeSmtpSettings } = await import("@/lib/smtp")
        const result = await composeSmtpSettings({
            host: "",
            port: 587,
            secure: false,
            user: "",
            password: "secret",
            fromName: "",
            from: "",
            rejectUnauthorized: true,
        })
        expect(result).toEqual({ ok: false, error: "Tetapkan hos SMTP dan alamat From yang sah." })
    })

    it("returns form-rule errors from shared schemas in Bahasa Melayu", async () => {
        const { createApiKeyForUser } = await import("@/lib/api-key")
        expect(await createApiKeyForUser("user", "   ", { disableExpiry: true })).toEqual({ error: "Masukkan nama untuk kunci ini" })
        state.locale = "en"
        expect(await createApiKeyForUser("user", "   ", { disableExpiry: true })).toEqual({ error: "Enter a name for this key" })
    })

    it("keeps English when the cookie is English or missing", async () => {
        const { createFolder } = await import("@/app/action/folder")
        state.locale = "en"
        expect(await createFolder("")).toEqual({ error: "Enter a folder name" })
        state.locale = undefined
        expect(await createFolder("")).toEqual({ error: "Enter a folder name" })
    })
})
