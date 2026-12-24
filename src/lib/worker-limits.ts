export const MAX_JOB_ATTEMPTS = 3

/**
 * A RUNNING job is owned by the worker that claimed it while its heartbeat is fresher than this. Workers heartbeat every poll,
 * so a job whose heartbeat is older is abandoned and may be re-queued, and replicas never re-queue each other's live jobs.
 */
export const JOB_LEASE_MS = 2 * 60 * 1000

export const DEFAULT_ENCODE_TIMEOUT_SECONDS = 3600
export const DEFAULT_THUMBNAIL_TIMEOUT_SECONDS = 300

export type FfmpegTimeoutKind = "encode" | "thumbnail"

/** Returns the per-run ffmpeg timeout in seconds from `FFMPEG_ENCODE_TIMEOUT_SECONDS` / `FFMPEG_THUMBNAIL_TIMEOUT_SECONDS`, falling back to the default for blank or non-positive-integer values. */
export function ffmpegTimeoutSeconds(kind: FfmpegTimeoutKind, env: Record<string, string | undefined> = process.env): number {
    const fallback = kind === "encode" ? DEFAULT_ENCODE_TIMEOUT_SECONDS : DEFAULT_THUMBNAIL_TIMEOUT_SECONDS
    const raw = env[kind === "encode" ? "FFMPEG_ENCODE_TIMEOUT_SECONDS" : "FFMPEG_THUMBNAIL_TIMEOUT_SECONDS"]?.trim()
    if (!raw) return fallback
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}
