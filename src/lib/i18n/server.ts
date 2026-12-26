import { cookies } from "next/headers"
import {
    LOCALE_COOKIE,
    resolveLocale,
    translate,
    type Locale,
    type TranslationKey,
} from "@/lib/i18n/messages"

/** Reads the active `Locale` from the request's locale cookie, defaulting to `"en"` outside a request context. */
export async function getServerLocale(): Promise<Locale> {
    try {
        const store = await cookies()
        return resolveLocale(store.get(LOCALE_COOKIE)?.value)
    } catch {
        return "en"
    }
}

/** Returns the current request's `locale` and a bound `t` translator function for Server Components and actions. */
export async function getServerTranslations() {
    const locale = await getServerLocale()
    const t = (key: TranslationKey, params?: Record<string, string | number>) =>
        translate(locale, key, params)
    return { locale, t }
}
