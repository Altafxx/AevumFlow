"use client"

import VideoPlayer from "./hls";

interface VideoWrapperProps {
    src: string;
    title: string;
    availableResolutions: number[];
}

/** Wraps `VideoPlayer` with AevumFlow's Plyr theme CSS variables. */
export default function VideoWrapper({ src, availableResolutions }: VideoWrapperProps) {
    return (
        <div className="[--plyr-color-main:#F5A524] [--plyr-video-background:#1B1F3A]">
            <VideoPlayer src={src} availableResolutions={availableResolutions} />
        </div>
    );
}
