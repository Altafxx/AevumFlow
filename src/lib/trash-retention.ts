export const TRASH_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * DAY_MS

export function trashExpiresAt(trashedAt: Date | string): Date {
    const start = trashedAt instanceof Date ? trashedAt.getTime() : Date.parse(trashedAt)
    return new Date(start + TRASH_RETENTION_MS)
}

export function daysUntilPurge(trashedAt: Date | string, now: Date | number = Date.now()): number {
    const nowMs = now instanceof Date ? now.getTime() : now
    const remainingMs = trashExpiresAt(trashedAt).getTime() - nowMs
    if (remainingMs <= 0) return 0
    return Math.ceil(remainingMs / DAY_MS)
}

export function isTrashExpired(trashedAt: Date | string, now: Date | number = Date.now()): boolean {
    const nowMs = now instanceof Date ? now.getTime() : now
    return trashExpiresAt(trashedAt).getTime() <= nowMs
}
