import { execFile, spawn } from 'node:child_process';

/** How much of ffmpeg's stderr to keep for an error message; the tail is where the reason is. */
const STDERR_TAIL_BYTES = 4096;

/** ffprobe only reads headers, so a minute is far beyond a healthy run. */
export const FFPROBE_TIMEOUT_MS = 60_000;

export type FfprobeStream = {
    codec_type?: string;
    width?: number;
    height?: number;
    tags?: { rotate?: string | number };
    side_data_list?: Array<{ rotation?: number | string }>;
};

export type FfprobeData = {
    streams: FfprobeStream[];
    format?: { duration?: string };
};

/** `-c copy` into an MP4 with the index at the front, which nginx-vod needs to serve the original rendition. */
export function remuxArgs(inputPath: string, outputPath: string): string[] {
    return ['-i', inputPath, '-c', 'copy', '-movflags', '+faststart', outputPath];
}

/** One H.264/AAC rendition at a fixed size and constant bitrate (kbps), with 48-frame keyframes for HLS segmenting. */
export function encodeRenditionArgs(
    inputPath: string,
    outputPath: string,
    size: { width: number; height: number },
    bitrateKbps: number,
): string[] {
    return [
        '-i', inputPath,
        '-vf', `scale=${size.width}:${size.height}:flags=lanczos`,
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-g', '48',
        '-keyint_min', '48',
        '-preset', 'fast',
        '-profile:v', 'high',
        '-level', '4.1',
        '-b:v', `${bitrateKbps}k`,
        '-minrate', `${bitrateKbps}k`,
        '-maxrate', `${bitrateKbps}k`,
        '-bufsize', `${bitrateKbps * 2}k`,
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        '-f', 'mp4',
        outputPath,
    ];
}

/** A looping GIF from a filter graph whose output pad is `[v]`, limited to `frameCount` frames. */
export function gifPreviewArgs(inputPath: string, outputPath: string, filter: string, frameCount: number): string[] {
    return [
        '-i', inputPath,
        '-filter_complex', filter,
        '-map', '[v]',
        '-frames:v', String(frameCount),
        '-loop', '0',
        '-an',
        '-f', 'gif',
        outputPath,
    ];
}

/** One still frame at `seconds`, written in the format of `outputPath`'s extension (WebP for thumbnails). */
export function stillFrameArgs(inputPath: string, outputPath: string, seconds: number): string[] {
    return ['-ss', String(seconds), '-i', inputPath, '-frames:v', '1', '-an', '-update', '1', outputPath];
}

/**
 * Runs `command` and resolves when it exits 0. It is killed with SIGKILL after `timeoutMs`, and a failure rejects with the
 * exit code or signal and the end of stderr.
 */
export function runMediaTool(command: string, args: string[], timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGKILL');
        }, timeoutMs);

        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk: string) => {
            stderr = (stderr + chunk).slice(-STDERR_TAIL_BYTES);
        });
        child.on('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            if (code === 0) {
                resolve();
                return;
            }
            const reason = timedOut
                ? `timed out after ${Math.round(timeoutMs / 1000)}s`
                : signal ? `was killed by ${signal}` : `exited with code ${code}`;
            const detail = stderr.trim();
            reject(new Error(`${command} ${reason}${detail ? `: ${detail}` : ''}`));
        });
    });
}

/** Runs ffmpeg quietly, overwriting the output, killed after `timeoutSeconds`. */
export function runFfmpeg(args: string[], timeoutSeconds: number): Promise<void> {
    return runMediaTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], timeoutSeconds * 1000);
}

/** Reads a file's streams and container format with ffprobe as JSON. */
export function ffprobe(inputPath: string, timeoutMs: number = FFPROBE_TIMEOUT_MS): Promise<FfprobeData> {
    return new Promise((resolve, reject) => {
        execFile(
            'ffprobe',
            ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', inputPath],
            { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 10 * 1024 * 1024 },
            (error, stdout, stderr) => {
                if (error) {
                    const detail = String(stderr).trim();
                    reject(new Error(`ffprobe failed for ${inputPath}${detail ? `: ${detail}` : `: ${error.message}`}`));
                    return;
                }
                try {
                    const parsed = JSON.parse(stdout) as Partial<FfprobeData>;
                    resolve({ streams: parsed.streams ?? [], format: parsed.format });
                } catch {
                    reject(new Error(`ffprobe returned unreadable output for ${inputPath}`));
                }
            },
        );
    });
}
