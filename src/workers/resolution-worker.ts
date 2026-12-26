import { join } from 'path';
import { createLowestResolutionPreview } from '../lib/thumbnail-preview';
import { copyFile, writeFile, mkdir } from 'fs/promises';
import { db } from '@/lib/db-client';
import {
    getBitrateForResolution,
    getDisplayDimensions,
    getOriginalResolutionName,
    getResolutions,
    type Resolution,
} from '@/lib/video-resolutions';
import { createLogger } from '@/lib/logger';
import { encodeRenditionArgs, ffprobe, remuxArgs, runFfmpeg, type FfprobeStream } from '@/lib/ffmpeg';
import { ffmpegTimeoutSeconds } from '@/lib/worker-limits';

const log = createLogger('worker-encode');

export type VideoJob = {
    fileName: string
    videopath: string
    videoId: number
    storageDir: string
}

interface KalturaManifest {
    sequences: {
        clips: {
            type: string;
            path: string;
        }[];
    }[];
}

/** Extracts rotation metadata from an ffprobe video stream's tags or side-data list. */
function getStreamRotation(stream: FfprobeStream): number | string | undefined {
    const tagRotate = stream.tags?.rotate;
    if (tagRotate !== undefined) return tagRotate;
    return stream.side_data_list?.find((item) => item.rotation !== undefined)?.rotation;
}

// nginx-vod cannot read a fragmented upload, so the top rendition never
// appears in the master playlist and the player cannot switch to it.
const remuxForVod = (inputPath: string, outputPath: string): Promise<void> =>
    runFfmpeg(remuxArgs(inputPath, outputPath), ffmpegTimeoutSeconds('encode'));

/** Encodes a single H.264/AAC MP4 rendition at the target resolution with faststart enabled for nginx-vod, killed after the encode timeout. */
const processVideo = (inputPath: string, outputPath: string, resolution: Resolution): Promise<void> =>
    runFfmpeg(
        encodeRenditionArgs(inputPath, outputPath, resolution, getBitrateForResolution(resolution.shortSide)),
        ffmpegTimeoutSeconds('encode'),
    );

/** Writes the Kaltura/nginx-vod JSON manifest listing all encoded rendition paths for a video. */
const updateJsonManifest = async (fileName: string, storageDir: string, resolutions: Resolution[]): Promise<void> => {
    const jsonPath = join(process.cwd(), '/data/json/', storageDir, `${fileName}.json`);
    const ext = '.mp4';

    // Create manifest with each resolution in its own sequence
    const manifest: KalturaManifest = {
        sequences: resolutions.map(resolution => ({
            clips: [{
                type: 'source',
                path: `/etc/nginx/vod/${storageDir ? storageDir + '/' : ''}${fileName}/${resolution.name}${ext}`
            }]
        }))
    };

    // Write JSON manifest
    await writeFile(jsonPath, JSON.stringify(manifest, null, 4));
};

/** Probes an uploaded video, remuxes the original rendition, encodes lower-resolution renditions and hover preview, and writes the nginx-vod manifest. */
export async function processVideoResolutions(data: VideoJob, onProgress?: (stage: string) => void) {
    await db.videoVersion.deleteMany({ where: { videoId: data.videoId } })
    try {
        const metadata = await ffprobe(data.videopath);

        const videoStream = metadata.streams.find(s => s.codec_type === 'video');
        if (!videoStream || !videoStream.width || !videoStream.height) {
            throw new Error('No video stream found or invalid dimensions');
        }

        const { width: displayWidth, height: displayHeight } = getDisplayDimensions(
            videoStream.width,
            videoStream.height,
            getStreamRotation(videoStream),
        );
        const originalResolutionName = getOriginalResolutionName(displayWidth, displayHeight);
        onProgress?.(originalResolutionName);

        // Create paths with folder structure
        const vodFolderPath = join(process.cwd(), "data/vod", data.storageDir);

        await mkdir(join(vodFolderPath, data.fileName), { recursive: true });

        // Rename the original file with its resolution
        const originalFileName = `${originalResolutionName}.mp4`;
        const originalPath = join(vodFolderPath, data.fileName, originalFileName);

        const rawFileName = `raw.mp4`;
        const rawPath = join(vodFolderPath, data.fileName, rawFileName);

        try {
            await remuxForVod(data.videopath, originalPath);
        } catch (error) {
            log.warn('Failed to remux original rendition, copying it instead', { videoId: data.videoId, err: error });
            await copyFile(data.videopath, originalPath);
        }
        await copyFile(data.videopath, rawPath);

        // Get lower resolutions to process
        const resolutionsToProcess = getResolutions(displayWidth, displayHeight);

        // Process each lower resolution
        for (const resolution of resolutionsToProcess) {
            onProgress?.(resolution.name);
            const outputFileName = `${resolution.name}.mp4`;
            const outputPath = join(vodFolderPath, data.fileName, outputFileName);

            await processVideo(originalPath, outputPath, resolution);

            // Update database with new version
            await db.videoVersion.create({
                data: {
                    videoId: data.videoId,
                    resolution: resolution.name,
                    path: `/${data.storageDir ? data.storageDir + '/' : ''}${data.fileName}/${resolution.name}.mp4`
                }
            });
        }

        // Add original version to database
        await db.videoVersion.create({
            data: {
                videoId: data.videoId,
                resolution: originalResolutionName,
                path: `/${data.storageDir ? data.storageDir + '/' : ''}${data.fileName}/raw.mp4`
            }
        });

        try {
            onProgress?.("Preview");
            await createLowestResolutionPreview({
                renditionDirectory: join(vodFolderPath, data.fileName),
                outputPath: join(vodFolderPath, data.fileName, 'preview.mp4'),
            });
        } catch (error) {
            log.error('Failed to create hover video preview', { videoId: data.videoId, err: error });
        }

        // Update JSON manifest
        await updateJsonManifest(data.fileName, data.storageDir, [
            {
                width: displayWidth,
                height: displayHeight,
                shortSide: Math.min(displayWidth, displayHeight),
                name: originalResolutionName
            },
            ...resolutionsToProcess
        ]);

    } catch (error) {
        log.error('Failed to process video resolutions', { videoId: data.videoId, err: error });
        throw error
    }
}
