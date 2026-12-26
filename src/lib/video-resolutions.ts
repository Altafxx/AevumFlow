export interface Resolution {
    width: number;
    height: number;
    shortSide: number;
    name: string;
}

const STANDARD_TIERS = [
    { shortSide: 2160, name: '4k', bitrate: 45000 },
    { shortSide: 1440, name: '2k', bitrate: 16000 },
    { shortSide: 1080, name: '1080p', bitrate: 8000 },
    { shortSide: 720, name: '720p', bitrate: 5000 },
    { shortSide: 480, name: '480p', bitrate: 2500 },
    { shortSide: 360, name: '360p', bitrate: 1000 },
] as const;

/** Rounds a pixel dimension to the nearest even number (minimum 2), as libx264/yuv420p requires. */
export function roundToEven(value: number): number {
    return Math.max(2, Math.round(value / 2) * 2);
}

/**
 * Returns the display width and height after accounting for 90° / 270° rotation metadata
 * commonly present on vertical phone recordings.
 */
export function getDisplayDimensions(
    width: number,
    height: number,
    rotation?: number | string | null,
): { width: number; height: number } {
    const parsed = typeof rotation === 'string' ? Number.parseFloat(rotation) : (rotation ?? 0);
    const normalized = Number.isFinite(parsed) ? ((Math.round(parsed) % 360) + 360) % 360 : 0;
    if (normalized === 90 || normalized === 270) {
        return { width: height, height: width };
    }
    return { width, height };
}

/**
 * Computes lower-resolution renditions for any aspect ratio (16:9, 9:16, 1:1, 4:3, 21:9, etc.)
 * by scaling proportionally from the video's short edge and rounding to even pixel dimensions
 * required by libx264/yuv420p.
 */
export function getResolutions(originalWidth: number, originalHeight: number): Resolution[] {
    const originalShortSide = Math.min(originalWidth, originalHeight);
    if (originalShortSide <= 0 || originalWidth <= 0 || originalHeight <= 0) {
        return [];
    }

    return STANDARD_TIERS
        .filter((tier) => tier.shortSide < originalShortSide)
        .map((tier) => {
            const scale = tier.shortSide / originalShortSide;
            return {
                width: roundToEven(originalWidth * scale),
                height: roundToEven(originalHeight * scale),
                shortSide: tier.shortSide,
                name: tier.name,
            };
        });
}

/** Names the source rendition by its short edge: a standard tier name, "4k" for anything 2160+, otherwise `<short>p`. */
export function getOriginalResolutionName(originalWidth: number, originalHeight: number): string {
    const shortSide = Math.min(originalWidth, originalHeight);
    const exact = STANDARD_TIERS.find((tier) => tier.shortSide === shortSide);
    if (exact) return exact.name;
    if (shortSide >= 2160) return '4k';
    return `${shortSide}p`;
}

/** Returns the target bitrate (kbps) for a short edge, using the nearest lower standard tier and 1000 below 360p. */
export function getBitrateForResolution(shortSide: number): number {
    const exact = STANDARD_TIERS.find((tier) => tier.shortSide === shortSide);
    if (exact) return exact.bitrate;
    const nearest = STANDARD_TIERS.find((tier) => shortSide >= tier.shortSide);
    return nearest?.bitrate ?? 1000;
}
