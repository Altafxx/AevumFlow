import { translate, type Locale } from "@/lib/i18n/messages"

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 365 * 24 * 60 * 60],
    ["month", 30 * 24 * 60 * 60],
    ["week", 7 * 24 * 60 * 60],
    ["day", 24 * 60 * 60],
    ["hour", 60 * 60],
    ["minute", 60],
]

const formatters = new Map<Locale, Intl.RelativeTimeFormat>()

/** Returns a cached `Intl.RelativeTimeFormat` for the locale. */
function relativeFormat(locale: Locale) {
    let format = formatters.get(locale)
    if (!format) {
        format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
        formatters.set(locale, format)
    }
    return format
}

/** A short "3 days ago" style label in the given locale, falling back to "Just now" under a minute. */
export function relativeTimeLabel(date: Date | string, now = Date.now(), locale: Locale = "en"): string {
    const seconds = Math.round((new Date(date).getTime() - now) / 1000)
    for (const [unit, size] of RELATIVE_UNITS) {
        if (Math.abs(seconds) >= size) {
            return relativeFormat(locale).format(Math.trunc(seconds / size), unit)
        }
    }
    return translate(locale, "common.justNow")
}
