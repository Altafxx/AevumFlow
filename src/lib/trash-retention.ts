export const TRASH_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * DAY_MS

/** Returns when a trashed video becomes eligible for permanent deletion (30 days after `trashedAt`). */
export function trashExpiresAt(trashedAt: Date | string): Date {
    const start = trashedAt instanceof Date ? trashedAt.getTime() : Date.parse(trashedAt)
    return new Date(start + TRASH_RETENTION_MS)
}

/** Whole days (rounded up) until a trashed video is purged; 0 once it has expired. */
export function daysUntilPurge(trashedAt: Date | string, now: Date | number = Date.now()): number {
    const nowMs = now instanceof Date ? now.getTime() : now
    const remainingMs = trashExpiresAt(trashedAt).getTime() - nowMs
    if (remainingMs <= 0) return 0
    return Math.ceil(remainingMs / DAY_MS)
}

/** Whether a trashed video's 30-day retention has elapsed and it should be purged. */
export function isTrashExpired(trashedAt: Date | string, now: Date | number = Date.now()): boolean {
    const nowMs = now instanceof Date ? now.getTime() : now
    return trashExpiresAt(trashedAt).getTime() <= nowMs
}
