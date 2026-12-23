const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 365 * 24 * 60 * 60],
    ["month", 30 * 24 * 60 * 60],
    ["week", 7 * 24 * 60 * 60],
    ["day", 24 * 60 * 60],
    ["hour", 60 * 60],
    ["minute", 60],
]

const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" })

/** A short "3 days ago" style label, falling back to "Just now" under a minute. */
export function relativeTimeLabel(date: Date | string, now = Date.now()): string {
    const seconds = Math.round((new Date(date).getTime() - now) / 1000)
    for (const [unit, size] of RELATIVE_UNITS) {
        if (Math.abs(seconds) >= size) {
            return relativeFormat.format(Math.trunc(seconds / size), unit)
        }
    }
    return "Just now"
}
