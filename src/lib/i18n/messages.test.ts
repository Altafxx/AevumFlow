import { describe, expect, it } from "vitest"
import { isLocale, MESSAGES, resolveLocale, translate, type TranslationKey } from "./messages"

/** Returns the sorted `{token}` placeholder names in a message template. */
function placeholders(template: string) {
    return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
}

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

    it("uses the same placeholders and no empty messages in every locale", () => {
        for (const key of Object.keys(MESSAGES.en) as TranslationKey[]) {
            expect(MESSAGES.ms[key].trim(), key).not.toBe("")
            expect(placeholders(MESSAGES.ms[key]), key).toEqual(placeholders(MESSAGES.en[key]))
        }
    })

    it("interpolates parameters and leaves unknown tokens intact", () => {
        expect(translate("en", "upload.limits", { size: 250 })).toBe(
            "MP4, MOV, or WebM up to 250 MB. Encoding starts as soon as the upload finishes.",
        )
        expect(translate("ms", "explore.empty.tagTitle", { tag: "demo" })).toBe("Tiada video awam bertag #demo")
        expect(translate("en", "common.videoCount.other")).toBe("{count} videos")
    })

    it("translates the main page headings", () => {
        expect(translate("ms", "login.title")).toBe("Log masuk")
        expect(translate("ms", "explore.title")).toBe("Teroka")
        expect(translate("ms", "upload.title")).toBe("Muat naik video")
        expect(translate("ms", "settings.title")).toBe("Tetapan")
    })
})
