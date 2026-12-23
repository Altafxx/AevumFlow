export const MAX_UPLOAD_SIZE_MB_MIN = 10
export const MAX_UPLOAD_SIZE_MB_MAX = 8000
export const DEFAULT_MAX_UPLOAD_SIZE_MB = 100

export function clampMaxUploadSizeMb(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return DEFAULT_MAX_UPLOAD_SIZE_MB
    return Math.min(MAX_UPLOAD_SIZE_MB_MAX, Math.max(MAX_UPLOAD_SIZE_MB_MIN, Math.trunc(parsed)))
}

export function isValidMaxUploadSizeMb(value: unknown): value is number {
    return (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= MAX_UPLOAD_SIZE_MB_MIN &&
        value <= MAX_UPLOAD_SIZE_MB_MAX
    )
}

export function mbToBytes(mb: number): number {
    return mb * 1024 * 1024
}
