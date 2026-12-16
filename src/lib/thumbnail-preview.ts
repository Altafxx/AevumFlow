import Ffmpeg from 'fluent-ffmpeg';
import { copyFile, mkdir, readdir, symlink, unlink } from 'fs/promises';
import { dirname, join, relative } from 'path';

/**
 * Preview files that can stand in for the still thumbnail.
 * The thumbnail worker stores the GIF, and the resolution worker stores preview.mp4.
 * The home page plays whichever one the admin selected.
 *
 * A GIF can be made from the source file during thumbnail processing.
 * A video preview reuses a rendition the resolution worker has already written, so it has to run
 * after that directory exists. The ladder currently ends at 360p; 144p is selected when that file is present.
 */

export const GIF_FRAME_COUNT = 5;
export const GIF_FRAME_INTERVAL_SECONDS = 0.7;
export const GIF_PREVIEW_WIDTH = 480;

const RESOLUTION_HEIGHTS: Record<string, number> = {
    '144p': 144,
    '240p': 240,
    '360p': 360,
    '480p': 480,
    '720p': 720,
    '1080p': 1080,
    '2k': 1440,
    '4k': 2160,
};

const IGNORED_RENDITION_FILES = new Set(['raw.mp4', 'preview.mp4']);

export type ThumbnailPreviewRequest =
    | {
        kind: 'gif';
        videoPath: string;
        outputPath: string;
        frameCount?: number;
        intervalSeconds?: number;
        width?: number;
    }
    | {
        kind: 'video';
        renditionDirectory: string;
        outputPath: string;
        /** symlink tries a relative link first and copies if the filesystem refuses it. */
        method?: 'symlink' | 'copy';
    };

export async function createThumbnailPreview(request: ThumbnailPreviewRequest) {
    if (request.kind === 'gif') {
        await generateGifPreview(request);
        return { kind: 'gif' as const, outputPath: request.outputPath };
    }

    const preview = await createLowestResolutionPreview(request);
    return { kind: 'video' as const, ...preview };
}

export async function generateGifPreview(options: {
    videoPath: string;
    outputPath: string;
    frameCount?: number;
    intervalSeconds?: number;
    width?: number;
}): Promise<void> {
    const frameCount = options.frameCount ?? GIF_FRAME_COUNT;
    const intervalSeconds = options.intervalSeconds ?? GIF_FRAME_INTERVAL_SECONDS;
    const width = options.width ?? GIF_PREVIEW_WIDTH;

    if (!Number.isInteger(frameCount) || frameCount < 1) {
        throw new Error('Frame count must be a positive integer');
    }
    if (!(intervalSeconds > 0)) {
        throw new Error('Frame interval must be greater than 0');
    }
    if (!Number.isInteger(width) || width < 2) {
        throw new Error('Preview width must be an integer of at least 2');
    }

    const intervalMs = Math.round(intervalSeconds * 1000);
    // One chain samples a frame every interval, then the palette chains color the GIF.
    const filter = `[0:v]fps=1000/${intervalMs},scale=${width}:-1:flags=lanczos,split[s0][s1];` +
        '[s0]palettegen=stats_mode=diff[p];' +
        '[s1][p]paletteuse=dither=bayer:bayer_scale=5[v]';

    await mkdir(dirname(options.outputPath), { recursive: true });

    await new Promise<void>((resolve, reject) => {
        Ffmpeg(options.videoPath)
            .complexFilter(filter, ['[v]'])
            .outputOptions([
                '-frames:v', String(frameCount),
                '-loop', '0',
                '-an',
                '-f', 'gif',
            ])
            .on('end', () => resolve())
            .on('error', reject)
            .save(options.outputPath);
    });
}

export function pickLowestResolutionFile(fileNames: string[]): string | null {
    let best: { name: string; height: number } | null = null;

    for (const name of fileNames) {
        if (!name.endsWith('.mp4') || IGNORED_RENDITION_FILES.has(name)) continue;

        const height = RESOLUTION_HEIGHTS[name.slice(0, -4)];
        if (height == null) continue;
        if (!best || height < best.height) best = { name, height };
    }

    return best?.name ?? null;
}

export async function createLowestResolutionPreview(options: {
    renditionDirectory: string;
    outputPath: string;
    method?: 'symlink' | 'copy';
}): Promise<{ sourcePath: string; outputPath: string; method: 'symlink' | 'copy'; resolution: string }> {
    const fileName = pickLowestResolutionFile(await readdir(options.renditionDirectory));
    if (!fileName) {
        throw new Error(`No encoded resolution file found in ${options.renditionDirectory}`);
    }

    const sourcePath = join(options.renditionDirectory, fileName);
    const method = await placePreviewFile(sourcePath, options.outputPath, options.method ?? 'symlink');

    return {
        sourcePath,
        outputPath: options.outputPath,
        method,
        resolution: fileName.slice(0, -4),
    };
}

async function placePreviewFile(
    sourcePath: string,
    outputPath: string,
    method: 'symlink' | 'copy',
): Promise<'symlink' | 'copy'> {
    await mkdir(dirname(outputPath), { recursive: true });
    await removeIfPresent(outputPath);

    if (method === 'copy') {
        await copyFile(sourcePath, outputPath);
        return 'copy';
    }

    try {
        await symlink(relative(dirname(outputPath), sourcePath), outputPath);
        return 'symlink';
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'ENOSYS') {
            throw error;
        }
        await copyFile(sourcePath, outputPath);
        return 'copy';
    }
}

async function removeIfPresent(path: string): Promise<void> {
    try {
        await unlink(path);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
}
