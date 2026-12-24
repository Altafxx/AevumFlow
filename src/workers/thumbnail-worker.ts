import Ffmpeg from 'fluent-ffmpeg';
import { join } from 'path';
import { Client } from 'minio';
import defaultConfig from '../lib/default-config';
import { generateGifPreview } from '../lib/thumbnail-preview';
import { mkdir, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { db } from '@/lib/db-client';
import { thumbnailBucket } from '@/lib/thumbnail-storage';
import { createLogger } from '@/lib/logger';
import { ffmpegTimeoutSeconds } from '@/lib/worker-limits';
import { probeDurationSeconds, thumbnailTimemarkSeconds } from '@/lib/thumbnail-timemark';
import type { VideoJob } from '@/workers/resolution-worker';

const log = createLogger('worker-thumbnail');

// Initialize Minio client in the worker
const config = defaultConfig();

const minioClient = new Client({
    endPoint: config.minio.endPoint,
    port: config.minio.port,
    useSSL: config.minio.useSSL,
    accessKey: config.minio.accessKey,
    secretKey: config.minio.secretKey,
});

/** Generates a hover GIF preview and WebP thumbnail for a video, uploads the thumbnail to MinIO, and updates the video record. */
export async function processVideoThumbnail(data: VideoJob, onProgress?: (stage: string) => void) {
    onProgress?.("Thumbnail");
    const tempThumbnailPath = join(tmpdir(), 'video-thumbnails');
    const thumbnailFile = join(tempThumbnailPath, `${data.fileName}.webp`);

    try {
        // Ensure temporary directory exists
        await mkdir(tempThumbnailPath, { recursive: true });

        const gifFile = join(process.cwd(), 'data', 'previews', `${data.fileName}.gif`);
        try {
            await mkdir(join(process.cwd(), 'data', 'previews'), { recursive: true });
            await generateGifPreview({
                videoPath: data.videopath,
                outputPath: gifFile,
            });
        } catch (error) {
            log.error('Failed to generate GIF preview', { videoId: data.videoId, err: error });
            await unlink(gifFile).catch(() => undefined);
        }

        // Generate thumbnail. Clips shorter than the usual 2-second mark use their midpoint so the frame exists.
        const durationSeconds = await probeDurationSeconds(data.videopath);
        const timemark = thumbnailTimemarkSeconds(durationSeconds);
        await new Promise((resolve, reject) => {
            Ffmpeg(data.videopath, { timeout: ffmpegTimeoutSeconds('thumbnail') })
                .takeScreenshots({
                    count: 1,
                    timemarks: [String(timemark)],
                    filename: `${data.fileName}.webp`,
                }, tempThumbnailPath)
                .on('end', resolve)
                .on('error', reject);
        });

        // Upload to MinIO without folder structure
        await minioClient.fPutObject(
            thumbnailBucket(),
            `${data.fileName}.webp`,
            thumbnailFile,
            { 'Content-Type': 'image/webp' }
        );

        await db.video.update({
            where: { id: data.videoId },
            data: {
                thumbnail: `/thumbnails/${data.fileName}`
            }
        });

    } catch (error) {
        log.error('Failed to generate thumbnail', { videoId: data.videoId, err: error });
        throw error
    } finally {
        // Clean up: Remove temporary thumbnail file
        try {
            await unlink(thumbnailFile);
        } catch (error) {
            log.warn('Failed to clean up thumbnail file', { videoId: data.videoId, err: error });
        }

    }
}
