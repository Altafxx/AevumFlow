"use client"

import dynamic from "next/dynamic"

const VideoWrapper = dynamic(() => import("@/components/video-wrapper"), {
    ssr: false,
})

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
