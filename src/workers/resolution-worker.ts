import Ffmpeg from 'fluent-ffmpeg';
import { join } from 'path';
import { createLowestResolutionPreview } from '../lib/thumbnail-preview';
import { copyFile, writeFile, mkdir } from 'fs/promises';
import { db } from '@/lib/db-client';

export type VideoJob = {
    fileName: string
    videopath: string
    videoId: number
    folderPath: string
}

interface Resolution {
    width: number;
    height: number;
    name: string;
}

interface KalturaManifest {
    sequences: {
        clips: {
            type: string;
            path: string;
        }[];
    }[];
}

const getResolutions = (originalHeight: number): Resolution[] => {
    /* eslint-disable @typescript-eslint/no-unused-vars */
    const resolutions: Resolution[] = [];
    const possibleResolutions = [
        { width: 3840, height: 2160, name: '4k' },
        { width: 2560, height: 1440, name: '2k' },
        { width: 1920, height: 1080, name: '1080p' },
        { width: 1280, height: 720, name: '720p' },
        { width: 854, height: 480, name: '480p' },
        { width: 640, height: 360, name: '360p' }
    ];

    // Only include resolutions lower than the original
    return possibleResolutions.filter(res => res.height < originalHeight);
};

// nginx-vod cannot read a fragmented upload, so the top rendition never
// appears in the master playlist and the player cannot switch to it.
const remuxForVod = (inputPath: string, outputPath: string): Promise<void> => {
    return new Promise((resolve, reject) => {
        Ffmpeg(inputPath)
            .outputOptions(['-c', 'copy', '-movflags', '+faststart'])
            .on('end', () => resolve())
            .on('error', reject)
            .save(outputPath);
    });
};

const processVideo = async (inputPath: string, outputPath: string, resolution: Resolution): Promise<void> => {
    return new Promise((resolve, reject) => {
        Ffmpeg(inputPath)
            .size(`${resolution.width}x${resolution.height}`)
            // Add keyframe settings
            .addOption('-g', '48') // Keyframe every 48 frames
            .addOption('-keyint_min', '48')
            // Add better encoding settings
            .addOption('-preset', 'fast') // Balance between speed and quality
            .addOption('-profile:v', 'high')
            .addOption('-level', '4.1')
            // Add better bitrate control
            .videoBitrate(getBitrateForResolution(resolution.height), true) // true enables CBR
            .addOption('-maxrate', `${getBitrateForResolution(resolution.height)}k`)
            .addOption('-bufsize', `${getBitrateForResolution(resolution.height) * 2}k`)
            // Add better audio settings
            .audioCodec('aac')
            .audioBitrate('128k')
            .videoCodec('libx264')
            .format('mp4')
            .outputOptions('-movflags +faststart')
            .on('end', () => resolve())
            .on('error', reject)
            .save(outputPath);
    });
};

const getOriginalResolutionName = (height: number): string => {
    const possibleResolutions = [
        { height: 2160, name: '4k' },
        { height: 1440, name: '2k' },
        { height: 1080, name: '1080p' },
        { height: 720, name: '720p' },
        { height: 480, name: '480p' },
        { height: 360, name: '360p' }
    ];

    // Find the closest matching resolution
    const resolution = possibleResolutions.find(res => res.height === height)
        || possibleResolutions[0]; // Default to highest if no match
    return resolution.name;
};

const updateJsonManifest = async (fileName: string, folderPath: string, resolutions: Resolution[]): Promise<void> => {
    const jsonPath = join(process.cwd(), '/data/json/', folderPath, `${fileName}.json`);
    const ext = '.mp4';

    // Create manifest with each resolution in its own sequence
    const manifest: KalturaManifest = {
        sequences: resolutions.map(resolution => ({
            clips: [{
                type: 'source',
                path: `/etc/nginx/vod/${folderPath ? folderPath + '/' : ''}${fileName}/${resolution.name}${ext}`
            }]
        }))
    };

    // Write JSON manifest
    await writeFile(jsonPath, JSON.stringify(manifest, null, 4));
};

export async function processVideoResolutions(data: VideoJob, onProgress?: (stage: string) => void) {
    await db.videoVersion.deleteMany({ where: { videoId: data.videoId } })
    try {
        const metadata = await new Promise<Ffmpeg.FfprobeData>((resolve, reject) => {
            Ffmpeg.ffprobe(data.videopath, (err, metadata) => {
                if (err) reject(err);
                else resolve(metadata);
            });
        });

        const videoStream = metadata.streams.find(s => s.codec_type === 'video');
        if (!videoStream || !videoStream.height) {
            throw new Error('No video stream found or invalid height');
        }

        const originalHeight = videoStream.height;
        const originalResolutionName = getOriginalResolutionName(originalHeight);
        onProgress?.(originalResolutionName);

        // Create paths with folder structure
        const vodFolderPath = join(process.cwd(), "data/vod", data.folderPath);

        await mkdir(join(vodFolderPath, data.fileName), { recursive: true });

        // Rename the original file with its resolution
        const originalFileName = `${originalResolutionName}.mp4`;
        const originalPath = join(vodFolderPath, data.fileName, originalFileName);

        const rawFileName = `raw.mp4`;
        const rawPath = join(vodFolderPath, data.fileName, rawFileName);

        try {
            await remuxForVod(data.videopath, originalPath);
        } catch (error) {
            console.error('Failed to remux original rendition, copying it instead:', error);
            await copyFile(data.videopath, originalPath);
        }
        await copyFile(data.videopath, rawPath);

        // Get lower resolutions to process
        const resolutionsToProcess = getResolutions(originalHeight);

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
                    path: `/${data.folderPath ? data.folderPath + '/' : ''}${data.fileName}/${resolution.name}.mp4`
                }
            });
        }

        // Add original version to database
        await db.videoVersion.create({
            data: {
                videoId: data.videoId,
                resolution: originalResolutionName,
                path: `/${data.folderPath ? data.folderPath + '/' : ''}${data.fileName}/raw.mp4`
            }
        });

        try {
            onProgress?.("Preview");
            await createLowestResolutionPreview({
                renditionDirectory: join(vodFolderPath, data.fileName),
                outputPath: join(vodFolderPath, data.fileName, 'preview.mp4'),
            });
        } catch (error) {
            console.error('Failed to create hover video preview:', error);
        }

        // Update JSON manifest
        await updateJsonManifest(data.fileName, data.folderPath, [
            {
                width: videoStream.width || 0,
                height: originalHeight,
                name: originalResolutionName
            },
            ...resolutionsToProcess
        ]);

    } catch (error) {
        console.error('Failed to process video resolutions:', error);
        throw error
    }
}

// Add this helper function to calculate appropriate bitrates
function getBitrateForResolution(height: number): number {
    const bitrates = {
        2160: 45000, // 4K
        1440: 16000, // 2K
        1080: 8000,  // Full HD
        720: 5000,   // HD
        480: 2500,   // SD
        360: 1000    // Low
    };

    return bitrates[height as keyof typeof bitrates] || 1000; // Default to 1000k if height not found
}
