"use client"

import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path"
import { Building2, Clock, FolderIcon, Loader2, PlayCircle } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useState } from "react"

export function HomeVideoCard({
    href,
    title,
    description,
    createdLabel,
    thumbnailSrc,
    isProcessing,
    isReady,
    folderName,
    workspaceName,
    hover,
    gifSrc,
    videoSrc,
}: {
    href: string
    title: string
    description: string | null
    createdLabel: string
    thumbnailSrc: string
    isProcessing: boolean
    isReady: boolean
    folderName: string | null
    workspaceName?: string | null
    hover: HomeHoverPreview
    gifSrc: string | null
    videoSrc: string | null
}) {
    const [active, setActive] = useState(false)
    const showGif = hover === "gif" && active && gifSrc
    const showVideo = hover === "video" && active && videoSrc

    return (
        <Link
            href={href}
            className="group"
            onMouseEnter={() => setActive(true)}
            onMouseLeave={() => setActive(false)}
            onFocus={() => setActive(true)}
            onBlur={() => setActive(false)}
        >
            <Card className="h-full overflow-hidden border bg-card/50 backdrop-blur-xs hover:bg-card/80 transition-all duration-300">
                <CardHeader className="relative p-0">
                    <div className="overflow-hidden aspect-video relative">
                        <Image
                            src={thumbnailSrc}
                            alt={title}
                            fill
                            unoptimized={thumbnailSrc === placeholderThumbnailUrl}
                            className={`object-cover transition-transform duration-300 ${hover === "zoom" ? "group-hover:scale-105" : ""}`}
                        />
                        {showGif ? (
                            // The GIF is a short preview, so it stays a plain image and is not passed through the optimizer.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={gifSrc}
                                alt=""
                                className="absolute inset-0 h-full w-full object-cover"
                            />
                        ) : null}
                        {showVideo ? (
                            <video
                                src={videoSrc}
                                className="absolute inset-0 h-full w-full object-cover"
                                muted
                                playsInline
                                loop
                                autoPlay
                            />
                        ) : null}
                        {hover === "zoom" ? (
                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300">
                                <PlayCircle className="w-12 h-12 text-white" />
                            </div>
                        ) : null}
                        {isProcessing ? (
                            <div className="absolute right-2 top-2 flex items-center gap-1 bg-background/80 backdrop-blur-xs text-foreground rounded-full px-3 py-1 text-xs">
                                <Loader2 size={12} className="animate-spin" />
                                Processing
                            </div>
                        ) : null}
                        {!isProcessing && isReady ? (
                            <div className="absolute right-2 top-2 bg-green-500/80 text-white px-2 py-1 rounded-full text-xs flex items-center gap-1.5">
                                <div className="w-1.5 h-1.5 bg-white rounded-full" />
                                Ready
                            </div>
                        ) : null}
                        {folderName ? (
                            <div className="absolute left-2 top-2 flex items-center gap-1 bg-background/80 backdrop-blur-xs text-foreground rounded-full px-3 py-1 text-xs">
                                <FolderIcon size={12} />
                                {folderName}
                            </div>
                        ) : null}
                    </div>
                </CardHeader>
                <CardContent className="p-4">
                    <CardTitle className="line-clamp-1 text-lg">{title}</CardTitle>
                    <CardDescription className="line-clamp-2 mt-2">{description}</CardDescription>
                </CardContent>
                <CardFooter className="p-4 pt-0">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Clock size={12} />
                        {createdLabel}
                        {workspaceName ? (
                            <>
                                <span>•</span>
                                <Building2 size={12} />
                                <span className="truncate">{workspaceName}</span>
                            </>
                        ) : null}
                    </div>
                </CardFooter>
            </Card>
        </Link>
    )
}
