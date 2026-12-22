export const WORKER_CONCURRENCY_MIN = 1
export const WORKER_CONCURRENCY_SLIDER_MAX = 16
export const WORKER_CONCURRENCY_MAX = 64

export function isValidWorkerConcurrency(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= WORKER_CONCURRENCY_MIN && value <= WORKER_CONCURRENCY_MAX
}

export function clampWorkerConcurrency(value: number | null | undefined): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return WORKER_CONCURRENCY_MIN
    return Math.min(WORKER_CONCURRENCY_MAX, Math.max(WORKER_CONCURRENCY_MIN, Math.trunc(value)))
}

export function envWorkerConcurrency(raw: string | undefined): number {
    if (!raw?.trim()) return WORKER_CONCURRENCY_MIN
    return clampWorkerConcurrency(Number(raw))
}
