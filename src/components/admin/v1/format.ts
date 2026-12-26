/** Formats an ISO timestamp string into a medium date and short time label in the given locale. */
export function formatCreatedAt(iso: string, locale = "en") {
    return new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(iso))
}

/** Formats a byte count into a human-readable B, KB, MB, GB, or TB string. */
export function formatBytes(bytes: number) {
    if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`
    const units = ["KB", "MB", "GB", "TB"]
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit += 1
    }
    const digits = value >= 10 ? 0 : 1
    return `${value.toFixed(digits)} ${units[unit]}`
}

/** Returns the trimmed name or an em-dash placeholder when empty or nullish. */
export function displayName(name: string | null | undefined) {
    return name?.trim() ? name : "—"
}
