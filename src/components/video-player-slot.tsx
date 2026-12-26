"use client"

import dynamic from "next/dynamic"

const VideoWrapper = dynamic(() => import("@/components/video-wrapper"), {
    ssr: false,
})

/** Client-only slot that dynamically loads `VideoWrapper` with SSR disabled for the video watch page. */
export function VideoPlayerSlot({
    src,
    title,
    availableResolutions,
}: {
    src: string
    title: string
    availableResolutions: number[]
}) {
    return <VideoWrapper src={src} title={title} availableResolutions={availableResolutions} />
}
