import { execFile } from 'node:child_process';

/** The still thumbnail is taken at 2 seconds for normal clips; shorter clips use the midpoint so the frame is inside the video. */
export const THUMBNAIL_TIMEMARK_SECONDS = 2;

/** Maximum time to wait for ffprobe to read the container duration before falling back to frame 0. */
export const DEFAULT_FFPROBE_TIMEOUT_MS = 30_000;

/**
 * Returns the second to grab the thumbnail frame from. Unknown or non-positive durations fall back to the first frame (0).
 * For clips shorter than 4 seconds the frame is taken at the midpoint, otherwise at 2 seconds.
 */
export function thumbnailTimemarkSeconds(durationSeconds: number | null | undefined): number {
    if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
    return Math.min(THUMBNAIL_TIMEMARK_SECONDS, durationSeconds / 2);
}

/**
 * Reads the container duration with ffprobe, bounded by `timeoutMs`.
 * Returns null on error, timeout, or unparseable output so the caller can fall back to the first frame.
 */
export function probeDurationSeconds(
    videoPath: string,
    timeoutMs: number = DEFAULT_FFPROBE_TIMEOUT_MS,
): Promise<number | null> {
    return new Promise((resolve) => {
        execFile(
            'ffprobe',
            ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoPath],
            { timeout: timeoutMs },
            (error, stdout) => {
                if (error) {
                    resolve(null);
                    return;
                }
                const duration = Number(stdout.trim());
                resolve(Number.isFinite(duration) ? duration : null);
            },
        );
    });
}
