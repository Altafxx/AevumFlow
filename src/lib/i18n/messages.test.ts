import { describe, expect, it } from "vitest"
import { isLocale, MESSAGES, resolveLocale, translate } from "./messages"

describe("i18n messages", () => {
    it("resolves English and Malay locales with English fallback", () => {
        expect(isLocale("en")).toBe(true)
        expect(isLocale("ms")).toBe(true)
        expect(isLocale("fr")).toBe(false)

        expect(resolveLocale("ms")).toBe("ms")
        expect(resolveLocale("ms-MY")).toBe("ms")
        expect(resolveLocale("en-US")).toBe("en")
        expect(resolveLocale("unknown")).toBe("en")
        expect(resolveLocale(undefined)).toBe("en")
    })

    it("translates keys in English and Bahasa Melayu with complete parity", () => {
        expect(Object.keys(MESSAGES.ms).sort()).toEqual(Object.keys(MESSAGES.en).sort())
        expect(translate("en", "nav.home")).toBe("Home")
        expect(translate("ms", "nav.home")).toBe("Utama")
        expect(translate("ms", "nav.signOut")).toBe("Log keluar")
        expect(translate("ms", "menu.language")).toBe("Bahasa")
    })
})
