import { describe, expect, it } from 'vitest';
import {
    getBitrateForResolution,
    getDisplayDimensions,
    getOriginalResolutionName,
    getResolutions,
    roundToEven,
} from './video-resolutions';

describe('video-resolutions', () => {
    it('rounds to even numbers with a minimum of 2', () => {
        expect(roundToEven(853.33)).toBe(854);
        expect(roundToEven(1)).toBe(2);
        expect(roundToEven(720)).toBe(720);
    });

    it('swaps dimensions for 90 and 270 degree rotation metadata', () => {
        expect(getDisplayDimensions(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
        expect(getDisplayDimensions(1920, 1080, -90)).toEqual({ width: 1080, height: 1920 });
        expect(getDisplayDimensions(1920, 1080, '270')).toEqual({ width: 1080, height: 1920 });
        expect(getDisplayDimensions(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
        expect(getDisplayDimensions(1920, 1080, undefined)).toEqual({ width: 1920, height: 1080 });
    });

    it('preserves 16:9 landscape aspect ratio', () => {
        expect(getOriginalResolutionName(1920, 1080)).toBe('1080p');
        expect(getResolutions(1920, 1080)).toEqual([
            { width: 1280, height: 720, shortSide: 720, name: '720p' },
            { width: 854, height: 480, shortSide: 480, name: '480p' },
            { width: 640, height: 360, shortSide: 360, name: '360p' },
        ]);
    });

    it('preserves 9:16 vertical aspect ratio', () => {
        expect(getOriginalResolutionName(1080, 1920)).toBe('1080p');
        expect(getResolutions(1080, 1920)).toEqual([
            { width: 720, height: 1280, shortSide: 720, name: '720p' },
            { width: 480, height: 854, shortSide: 480, name: '480p' },
            { width: 360, height: 640, shortSide: 360, name: '360p' },
        ]);
    });

    it('preserves 1:1 square aspect ratio', () => {
        expect(getOriginalResolutionName(1080, 1080)).toBe('1080p');
        expect(getResolutions(1080, 1080)).toEqual([
            { width: 720, height: 720, shortSide: 720, name: '720p' },
            { width: 480, height: 480, shortSide: 480, name: '480p' },
            { width: 360, height: 360, shortSide: 360, name: '360p' },
        ]);
    });

    it('preserves 4:3 and 21:9 ultrawide aspect ratios with even dimensions', () => {
        expect(getOriginalResolutionName(1440, 1080)).toBe('1080p');
        expect(getResolutions(1440, 1080)).toEqual([
            { width: 960, height: 720, shortSide: 720, name: '720p' },
            { width: 640, height: 480, shortSide: 480, name: '480p' },
            { width: 480, height: 360, shortSide: 360, name: '360p' },
        ]);

        expect(getOriginalResolutionName(2560, 1080)).toBe('1080p');
        const ultrawide = getResolutions(2560, 1080);
        expect(ultrawide).toEqual([
            { width: 1706, height: 720, shortSide: 720, name: '720p' },
            { width: 1138, height: 480, shortSide: 480, name: '480p' },
            { width: 854, height: 360, shortSide: 360, name: '360p' },
        ]);
        for (const r of ultrawide) {
            expect(r.width % 2).toBe(0);
            expect(r.height % 2).toBe(0);
        }
    });

    it('names non-standard short edges accurately and maps bitrates', () => {
        expect(getOriginalResolutionName(540, 960)).toBe('540p');
        expect(getBitrateForResolution(720)).toBe(5000);
        expect(getBitrateForResolution(540)).toBe(2500);
    });
});
