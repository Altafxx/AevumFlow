"use client"
import { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import Plyr from 'plyr';
import 'plyr/dist/plyr.css';
import { useI18n } from '@/components/i18n-provider';

const defaultHlsConfig = {
    enableWorker: true,
    lowLatencyMode: false,
    maxBufferSize: 512 * 1000 * 1000,
    maxBufferLength: 60,
    maxMaxBufferLength: 120,
    manifestLoadingMaxRetry: 6,
    manifestLoadingRetryDelay: 1000,
    manifestLoadingTimeOut: 20000,
    fragLoadingMaxRetry: 6,
    fragLoadingRetryDelay: 1000,
    fragLoadingTimeOut: 20000,
    startLevel: -1,
    abrEwmaDefaultEstimate: 5000000,
    abrBandWidthFactor: 0.95,
    abrBandWidthUpFactor: 0.7,
    abrMaxWithRealBitrate: true,
    testBandwidth: true,
    progressive: false,
    backBufferLength: 30,
};

/** Returns the short-edge pixel dimension used to label an HLS rendition across landscape and portrait aspect ratios. */
function levelShortSide(width: number, height: number): number {
    if (width > 0 && height > 0) return Math.min(width, height);
    return height;
}

/** Updates Plyr's quality menu label and checked radio item to reflect the currently playing rendition. */
function showPlayingQuality(video: HTMLVideoElement, quality: number) {
    const root = video.closest('.plyr');
    if (!root || !quality) return;

    const value = root.querySelector('.plyr__menu__value');
    if (value) value.textContent = `${quality}p`;

    root.querySelectorAll('[role="menuitemradio"]').forEach((item) => {
        item.setAttribute('aria-checked', item.getAttribute('value') === String(quality) ? 'true' : 'false');
    });
}

/** Renders the client-side HLS video player using hls.js (with native HLS fallback) and Plyr quality controls. */
export default function VideoPlayer({ src, availableResolutions = [] }: {
    src: string;
    availableResolutions?: number[];
}) {
    const { t } = useI18n();
    const videoRef = useRef<HTMLVideoElement>(null);
    const localhost = process.env.LOCALHOST;

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const https = localhost === 'true' ? 'http://' : 'https://';
        const secureUrl = src.replace('http://', https);
        const fallbackHeights = [...availableResolutions].filter((height) => height > 0).sort((a, b) => b - a);
        let player: Plyr | null = null;
        let hls: Hls | null = null;
        let acceptSelection = false;
        let playingHeight = 0;

        const revealQuality = (height: number) => {
            if (!height) return;
            playingHeight = height;
            showPlayingQuality(video, height);
        };

        const createPlayer = (heights: number[]) => {
            if (player) return;
            const options = heights.length ? heights : fallbackHeights;
            player = new Plyr(video, {
                controls: [
                    'play-large',
                    'play',
                    'progress',
                    'current-time',
                    'mute',
                    'volume',
                    'settings',
                    'fullscreen'
                ],
                settings: ['quality'],
                i18n: {
                    play: t('media.player.play'),
                    pause: t('media.player.pause'),
                    seek: t('media.player.seek'),
                    seekLabel: t('media.player.seekLabel'),
                    played: t('media.player.played'),
                    buffered: t('media.player.buffered'),
                    currentTime: t('media.player.currentTime'),
                    duration: t('media.player.duration'),
                    volume: t('media.player.volume'),
                    mute: t('media.player.mute'),
                    unmute: t('media.player.unmute'),
                    enterFullscreen: t('media.player.enterFullscreen'),
                    exitFullscreen: t('media.player.exitFullscreen'),
                    settings: t('media.player.settings'),
                    menuBack: t('media.player.menuBack'),
                    quality: t('media.player.quality'),
                },
                quality: {
                    default: options[0],
                    options,
                    forced: true,
                    onChange: (quality: number) => {
                        if (!acceptSelection) return;
                        if (hls) {
                            const levelIndex = hls.levels.findIndex((level) => levelShortSide(level.width, level.height) === quality);
                            if (levelIndex !== -1) hls.currentLevel = levelIndex;
                        }
                        revealQuality(quality);
                    }
                }
            });
            acceptSelection = true;
            player.on('ready', () => revealQuality(playingHeight));
        };

        video.controls = true;

        // Prefer hls.js whenever MSE is available. canPlayType() is also
        // "maybe" in desktop browsers, and that native path cannot switch
        // renditions, so the menu stays on its default label.
        if (Hls.isSupported()) {
            hls = new Hls({
                ...defaultHlsConfig,
                xhrSetup: (xhr, url) => {
                    const finalUrl = localhost === 'true' ? url : url.replace('http://', https);
                    xhr.open('GET', finalUrl);
                },
                capLevelToPlayerSize: false,
            });

            hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
                const heights = [...new Set(data.levels.map((level) => levelShortSide(level.width, level.height)).filter((height) => height > 0))]
                    .sort((a, b) => b - a);
                createPlayer(heights);
            });

            hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
                const level = hls?.levels[data.level];
                const height = level ? levelShortSide(level.width, level.height) : 0;
                revealQuality(height);
            });

            hls.on(Hls.Events.ERROR, (_event, data) => {
                if (!data.fatal || !hls) return;
                if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                    hls.startLoad();
                } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                    hls.recoverMediaError();
                } else {
                    hls.destroy();
                }
            });

            hls.loadSource(secureUrl);
            hls.attachMedia(video);
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = secureUrl;
            createPlayer(fallbackHeights);
            const onResize = () => revealQuality(levelShortSide(video.videoWidth, video.videoHeight));
            video.addEventListener('resize', onResize);
            return () => {
                video.removeEventListener('resize', onResize);
                player?.destroy();
                video.src = '';
            };
        } else {
            console.error('This browser does not support MSE');
        }

        return () => {
            player?.destroy();
            hls?.destroy();
            video.src = '';
        };
    }, [src, localhost, availableResolutions, t]);

    return (
        <div id="player" className='rounded-md overflow-clip'>
            <video
                data-displaymaxtap
                className='w-full max-h-[80vh] object-contain'
                ref={videoRef}
                playsInline
                preload="auto"
                crossOrigin="anonymous"
                style={{
                    transform: 'translateZ(0)',
                    willChange: 'transform'
                }}
            />
        </div>
    );
}
