export const API_KEY_EXPIRY_MONTHS = 3
const MAX_EXPIRY_MONTHS = 12 * 10

export function addCalendarMonths(date: Date, months: number) {
    const next = new Date(date.getTime())
    const day = next.getUTCDate()
    next.setUTCMonth(next.getUTCMonth() + months)
    if (next.getUTCDate() !== day) next.setUTCDate(0)
    return next
}

export function defaultApiKeyExpiry(from = new Date()) {
    return addCalendarMonths(from, API_KEY_EXPIRY_MONTHS)
}

export function isApiKeyExpired(expiresAt: Date | string | null, now = new Date()) {
    if (!expiresAt) return false
    const time = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime()
    return Number.isFinite(time) && time <= now.getTime()
}

export function toDateInputValue(date: Date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

/** End of the chosen local calendar day. Invalid dates return null. */
export function expiryInstantFromDateInput(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return null
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const end = new Date(year, month - 1, day, 23, 59, 59, 999)
    if (end.getFullYear() !== year || end.getMonth() !== month - 1 || end.getDate() !== day) return null
    return end.toISOString()
}

export function parseApiKeyExpiry(value: unknown, now = new Date()): { expiresAt: Date } | { error: string } {
    if (typeof value !== "string" || !value.trim()) return { error: "Choose an expiry date" }
    const parsed = new Date(value)
    if (!Number.isFinite(parsed.getTime())) return { error: "Choose a valid expiry date" }
    if (parsed.getTime() <= now.getTime()) return { error: "Choose an expiry date in the future" }
    if (parsed.getTime() > addCalendarMonths(now, MAX_EXPIRY_MONTHS).getTime()) {
        return { error: "Expiry must be within 10 years" }
    }
    return { expiresAt: parsed }
}
