import { en, type TranslationKey } from "./locales/en"
import { ms } from "./locales/ms"

export type { TranslationKey }

export const LOCALE_COOKIE = "aevumflow_locale"
export const LOCALE_STORAGE_KEY = "aevumflow_locale"

export const SUPPORTED_LOCALES = ["en", "ms"] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = "en"

export const LOCALE_LABELS: Record<Locale, { short: string; name: string }> = {
    en: { short: "EN", name: "English" },
    ms: { short: "BM", name: "Bahasa Melayu" },
}

/** Type guard checking whether a value is one of the supported locale codes (`"en"` or `"ms"`). */
export function isLocale(value: unknown): value is Locale {
    return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

/** Normalizes a locale string or BCP 47 tag (such as `"ms-MY"`) to a supported `Locale`, falling back to `DEFAULT_LOCALE`. */
export function resolveLocale(value: unknown): Locale {
    if (typeof value !== "string") return DEFAULT_LOCALE
    const normalized = value.trim().toLowerCase()
    if (normalized === "ms" || normalized.startsWith("ms-")) return "ms"
    if (normalized === "en" || normalized.startsWith("en-")) return "en"
    return DEFAULT_LOCALE
}

export const MESSAGES: Record<Locale, Record<TranslationKey, string>> = { en, ms }

/** Looks up a message by key for the given locale (falling back to `DEFAULT_LOCALE`) and interpolates `{token}` placeholders. */
export function translate(
    locale: Locale,
    key: TranslationKey,
    params?: Record<string, string | number>,
): string {
    const template = MESSAGES[locale]?.[key] ?? MESSAGES[DEFAULT_LOCALE][key]
    if (!params) return template
    return template.replace(/\{(\w+)\}/g, (_, token: string) =>
        token in params ? String(params[token]) : `{${token}}`,
    )
}
