import { describe, expect, it } from 'vitest';
import { encodeRenditionArgs, gifPreviewArgs, remuxArgs, runMediaTool, stillFrameArgs } from './ffmpeg';

const node = process.execPath;

describe('ffmpeg argument builders', () => {
    it('remuxes with stream copy and faststart', () => {
        expect(remuxArgs('in.mov', 'out.mp4')).toEqual(['-i', 'in.mov', '-c', 'copy', '-movflags', '+faststart', 'out.mp4']);
    });

    it('encodes an H.264/AAC rendition at a constant bitrate with a double-size buffer', () => {
        const args = encodeRenditionArgs('in.mp4', 'out.mp4', { width: 640, height: 360 }, 800);
        const option = (name: string) => args[args.indexOf(name) + 1];
        expect(args[0]).toBe('-i');
        expect(args[1]).toBe('in.mp4');
        expect(args.at(-1)).toBe('out.mp4');
        expect(option('-vf')).toBe('scale=640:360:flags=lanczos');
        expect(option('-c:v')).toBe('libx264');
        expect(option('-c:a')).toBe('aac');
        expect(option('-pix_fmt')).toBe('yuv420p');
        expect(option('-g')).toBe('48');
        expect(option('-keyint_min')).toBe('48');
        expect(option('-b:v')).toBe('800k');
        expect(option('-minrate')).toBe('800k');
        expect(option('-maxrate')).toBe('800k');
        expect(option('-bufsize')).toBe('1600k');
        expect(option('-b:a')).toBe('128k');
        expect(option('-movflags')).toBe('+faststart');
        expect(option('-f')).toBe('mp4');
    });

    it('maps the GIF filter output and limits the frame count', () => {
        const args = gifPreviewArgs('in.mp4', 'out.gif', '[0:v]fps=1[v]', 5);
        expect(args).toEqual(['-i', 'in.mp4', '-filter_complex', '[0:v]fps=1[v]', '-map', '[v]', '-frames:v', '5', '-loop', '0', '-an', '-f', 'gif', 'out.gif']);
    });

    it('seeks before the input for a single still frame', () => {
        expect(stillFrameArgs('in.mp4', 'thumb.webp', 1.5)).toEqual(['-ss', '1.5', '-i', 'in.mp4', '-frames:v', '1', '-an', '-update', '1', 'thumb.webp']);
    });
});

describe('runMediaTool', () => {
    it('resolves when the process exits 0', async () => {
        await expect(runMediaTool(node, ['-e', 'process.exit(0)'], 5_000)).resolves.toBeUndefined();
    });

    it('rejects with the exit code and the end of stderr', async () => {
        await expect(runMediaTool(node, ['-e', 'console.error("Invalid data found"); process.exit(1)'], 5_000))
            .rejects.toThrow(/exited with code 1: Invalid data found/);
    });

    it('kills a process that runs past the timeout', async () => {
        const started = Date.now();
        await expect(runMediaTool(node, ['-e', 'setTimeout(() => {}, 30_000)'], 300)).rejects.toThrow(/timed out/);
        expect(Date.now() - started).toBeLessThan(5_000);
    });

    it('rejects when the command does not exist', async () => {
        await expect(runMediaTool('definitely-not-ffmpeg', [], 5_000)).rejects.toThrow(/ENOENT/);
    });
});
