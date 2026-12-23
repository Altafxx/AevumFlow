const DAY_MS = 24 * 60 * 60 * 1000

export type WeekBucket = {
    /** ISO date (UTC) of the Monday that starts the week. */
    weekStart: string
    uploads: number
}

function startOfUtcWeek(time: number) {
    const date = new Date(time)
    const day = (date.getUTCDay() + 6) % 7
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day)
}

/** Uploads per UTC week (Monday start), oldest first, ending with the week that holds `now`. */
export function weeklyUploads(createdAt: (string | Date)[], now: number, weeks = 12): WeekBucket[] {
    const lastWeek = startOfUtcWeek(now)
    const firstWeek = lastWeek - (weeks - 1) * 7 * DAY_MS
    const counts = new Array<number>(weeks).fill(0)
    for (const value of createdAt) {
        const time = new Date(value).getTime()
        if (!Number.isFinite(time) || time < firstWeek) continue
        const index = Math.floor((startOfUtcWeek(time) - firstWeek) / (7 * DAY_MS))
        if (index >= 0 && index < weeks) counts[index] += 1
    }
    return counts.map((uploads, index) => ({
        weekStart: new Date(firstWeek + index * 7 * DAY_MS).toISOString().slice(0, 10),
        uploads,
    }))
}

export type StorageShare = {
    label: string
    bytes: number
    /** 0–1 share of the total. */
    share: number
    isOther: boolean
}

/**
 * Groups byte counts by label, keeps the largest `limit` groups, and folds the
 * rest into one "Everything else" entry. Empty groups are dropped.
 */
export function storageShares(entries: { label: string; bytes: number }[], limit = 5): StorageShare[] {
    const totals = new Map<string, number>()
    for (const entry of entries) {
        if (entry.bytes <= 0) continue
        totals.set(entry.label, (totals.get(entry.label) ?? 0) + entry.bytes)
    }
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const total = sorted.reduce((sum, [, bytes]) => sum + bytes, 0)
    if (total === 0) return []

    const top = sorted.length > limit ? sorted.slice(0, limit - 1) : sorted
    const rest = sorted.length > limit ? sorted.slice(limit - 1) : []
    const shares: StorageShare[] = top.map(([label, bytes]) => ({ label, bytes, share: bytes / total, isOther: false }))
    if (rest.length > 0) {
        const bytes = rest.reduce((sum, [, value]) => sum + value, 0)
        shares.push({ label: "Everything else", bytes, share: bytes / total, isOther: true })
    }
    return shares
}
