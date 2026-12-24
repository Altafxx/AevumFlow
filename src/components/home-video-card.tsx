"use client"

import { useI18n } from "@/components/i18n-provider"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import { Building2, FolderClosed } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useState } from "react"

/** Renders a clickable video card with thumbnail, optional hover GIF/video preview, processing progress bar, and folder or workspace metadata. */
export function HomeVideoCard({
    href,
    title,
    description,
    createdAt,
    createdLabel,
    thumbnailSrc,
    isProcessing,
    folderName,
    workspaceName,
    hover,
    gifSrc,
    videoSrc,
}: {
    href: string
    title: string
    description: string | null
    createdAt: string
    createdLabel: string
    thumbnailSrc: string
    isProcessing: boolean
    folderName: string | null
    workspaceName?: string | null
    hover: HomeHoverPreview
    gifSrc: string | null
    videoSrc: string | null
}) {
    const { t } = useI18n()
    const [active, setActive] = useState(false)
    const showGif = hover === "gif" && active && gifSrc
    const showVideo = hover === "video" && active && videoSrc
    const place = workspaceName
        ? { icon: Building2, label: workspaceName }
        : folderName
            ? { icon: FolderClosed, label: folderName }
            : null

    return (
        <Link
            href={href}
            className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
            onMouseEnter={() => setActive(true)}
            onMouseLeave={() => setActive(false)}
            onFocus={() => setActive(true)}
            onBlur={() => setActive(false)}
        >
            <div className="relative aspect-video overflow-hidden rounded-xl bg-[#1B1F3A]">
                <Image
                    src={thumbnailSrc}
                    alt=""
                    fill
                    unoptimized
                    className={`object-cover transition-transform duration-500 ease-out ${hover === "zoom" ? "group-hover:scale-[1.04]" : ""}`}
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
                {isProcessing ? (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A]/90 to-transparent px-3 pb-3 pt-10">
                        <p className="text-xs font-medium text-white">{t("video.processing")}</p>
                        <div className="relative mt-2 h-1 overflow-hidden rounded-full bg-white/20">
                            <div className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="mt-3 px-0.5">
                <h3 className="line-clamp-1 font-semibold leading-snug underline-offset-4 group-hover:underline">{title}</h3>
                {description ? (
                    <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{description}</p>
                ) : null}
                <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
                    {place ? (
                        <span className="flex min-w-0 items-center gap-1.5">
                            <place.icon size={12} aria-hidden className="shrink-0" />
                            <span className="truncate">{place.label}</span>
                        </span>
                    ) : null}
                    <time dateTime={createdAt} className="ml-auto shrink-0 tabular-nums">
                        {createdLabel}
                    </time>
                </div>
            </div>
        </Link>
    )
}
