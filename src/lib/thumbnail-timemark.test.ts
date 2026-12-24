import { describe, expect, it, vi } from 'vitest';

const execFileMock = vi.fn();
vi.mock('node:child_process', () => ({
    execFile: (...args: unknown[]) => execFileMock(...args),
}));

import { DEFAULT_FFPROBE_TIMEOUT_MS, probeDurationSeconds, thumbnailTimemarkSeconds } from './thumbnail-timemark';

describe('thumbnailTimemarkSeconds', () => {
    it('takes the frame at 2 seconds for clips of 4 seconds or longer', () => {
        expect(thumbnailTimemarkSeconds(4)).toBe(2);
        expect(thumbnailTimemarkSeconds(90)).toBe(2);
    });

    it('takes the frame at the midpoint for clips shorter than 4 seconds', () => {
        expect(thumbnailTimemarkSeconds(3)).toBe(1.5);
        expect(thumbnailTimemarkSeconds(1)).toBe(0.5);
        expect(thumbnailTimemarkSeconds(0.2)).toBe(0.1);
    });

    it('falls back to the first frame when the duration is unknown or invalid', () => {
        expect(thumbnailTimemarkSeconds(null)).toBe(0);
        expect(thumbnailTimemarkSeconds(undefined)).toBe(0);
        expect(thumbnailTimemarkSeconds(0)).toBe(0);
        expect(thumbnailTimemarkSeconds(-5)).toBe(0);
        expect(thumbnailTimemarkSeconds(Number.NaN)).toBe(0);
        expect(thumbnailTimemarkSeconds(Number.POSITIVE_INFINITY)).toBe(0);
    });
});

describe('probeDurationSeconds', () => {
    it('parses the duration from ffprobe stdout and passes the timeout option', async () => {
        execFileMock.mockImplementationOnce((_cmd, _args, opts, cb) => {
            expect(opts).toEqual({ timeout: DEFAULT_FFPROBE_TIMEOUT_MS });
            cb(null, '12.345\n');
        });
        expect(await probeDurationSeconds('/tmp/clip.mp4')).toBe(12.345);
    });

    it('returns null on ffprobe error or timeout', async () => {
        execFileMock.mockImplementationOnce((_cmd, _args, opts, cb) => {
            expect(opts).toEqual({ timeout: 500 });
            cb(Object.assign(new Error('killed'), { killed: true }), '');
        });
        expect(await probeDurationSeconds('/tmp/stuck.mp4', 500)).toBeNull();
    });

    it('returns null on non-numeric output', async () => {
        execFileMock.mockImplementationOnce((_cmd, _args, _opts, cb) => {
            cb(null, 'N/A\n');
        });
        expect(await probeDurationSeconds('/tmp/no-duration.mp4')).toBeNull();
    });
});
