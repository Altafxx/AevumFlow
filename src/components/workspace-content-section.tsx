"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { FolderClosed, Lock, Upload, UserPlus, Users, X, type LucideIcon } from "lucide-react"
import { AccessBadgeV1, VideoStatusBadgeV1 } from "@/components/admin/v1/badges"
import { TagText } from "@/components/tags-field"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/components/i18n-provider"
import { FolderVisibility } from "@/lib/folder-visibility"
import { ROUTES } from "@/lib/routes"
import { cn } from "@/lib/utils"
import type { VideoVisibility } from "@/lib/video-visibility"

export type WorkspaceVideoItem = {
    id: number
    publicId: string
    title: string
    visibility: VideoVisibility
    isProcessing: boolean
    isReady: boolean
    folderId: number | null
    folderName: string | null
    ownerName: string | null
    tags: string[]
    thumbnailSrc: string
    createdAt: string
    createdLabel: string
}

export type WorkspaceFolderItem = {
    id: number
    publicId: string
    name: string
    visibility: FolderVisibility
    videoCount: number
    memberCount: number
    locked: boolean
    createdAt: string
}

const FOLDER_ICONS: Record<FolderVisibility, LucideIcon> = {
    [FolderVisibility.WORKSPACE]: Users,
    [FolderVisibility.PRIVATE]: Lock,
    [FolderVisibility.INVITATION]: UserPlus,
}

type FolderFilter = "all" | "loose" | number

/** A shelf tile that filters the video list to one folder; locked folders render inert with a lock. */
function FolderTile({
    label,
    detail,
    icon: Icon,
    selected,
    locked,
    onSelect,
}: {
    label: string
    detail: string
    icon: LucideIcon
    selected: boolean
    locked?: boolean
    onSelect?: () => void
}) {
    const { t } = useI18n()
    const body = (
        <>
            <span className="flex items-center gap-2">
                <Icon className={cn("size-4 shrink-0", selected ? "text-foreground" : "text-muted-foreground")} aria-hidden />
                <span className="truncate font-medium">{label}</span>
            </span>
            <span className="mt-1 block truncate text-xs text-muted-foreground">{detail}</span>
        </>
    )

    if (locked) {
        return (
            <div className="w-44 shrink-0 cursor-not-allowed rounded-lg border border-dashed px-3.5 py-3 text-sm opacity-60" title={t("media.content.noAccessTitle")}>
                {body}
            </div>
        )
    }

    return (
        <button
            type="button"
            onClick={onSelect}
            aria-pressed={selected}
            className={cn(
                "w-44 shrink-0 rounded-lg border px-3.5 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-foreground/40 bg-muted" : "hover:bg-muted/50",
            )}
        >
            {body}
        </button>
    )
}

/** One library row: thumbnail, title, uploader and age, folder, tags, and access and status on the right. */
function VideoRow({
    video,
    activeTag,
    onTag,
}: {
    video: WorkspaceVideoItem
    activeTag: string | null
    onTag: (tag: string) => void
}) {
    const { t } = useI18n()
    return (
        <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-5">
            <Link
                href={ROUTES.video(video.publicId)}
                tabIndex={-1}
                aria-hidden
                className="relative aspect-video w-full shrink-0 overflow-hidden rounded-md bg-[#1B1F3A] sm:w-40"
            >
                <Image src={video.thumbnailSrc} alt="" fill unoptimized sizes="(min-width: 640px) 160px, 100vw" className="object-cover" />
                {video.isProcessing ? (
                    <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/20">
                        <span className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                    </span>
                ) : null}
            </Link>

            <div className="min-w-0 flex-1">
                <Link
                    href={ROUTES.video(video.publicId)}
                    className="block truncate font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    {video.title}
                </Link>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                    {video.ownerName ?? t("media.unknownUploader")},{" "}
                    <time dateTime={video.createdAt}>{video.createdLabel}</time>
                    {video.folderName ? (
                        <>
                            {` ${t("media.content.in")} `}
                            <span className="text-foreground/80">{video.folderName}</span>
                        </>
                    ) : null}
                </p>
                {video.tags.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-sm">
                        {video.tags.map((tag) => (
                            <button
                                key={tag}
                                type="button"
                                onClick={() => onTag(tag)}
                                aria-pressed={activeTag === tag}
                                aria-label={t("media.content.tagFilter", { tag })}
                                className="rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:font-medium aria-pressed:text-foreground"
                            >
                                <TagText name={tag} />
                            </button>
                        ))}
                    </div>
                ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-5 text-sm text-muted-foreground sm:w-56 sm:justify-end">
                <AccessBadgeV1 visibility={video.visibility} />
                <VideoStatusBadgeV1 isProcessing={video.isProcessing} isReady={video.isReady} />
            </div>
        </li>
    )
}

/** Renders `/workspace/content`: a folder shelf that filters a thumbnail list of the videos the viewer can watch in this workspace. */
export function WorkspaceContentSection({
    videos,
    folders,
    searching = false,
}: {
    videos: WorkspaceVideoItem[]
    folders: WorkspaceFolderItem[]
    /** The server already narrowed `videos` by the page's video search, so an empty list means no match rather than no uploads. */
    searching?: boolean
}) {
    const { t } = useI18n()
    const [folder, setFolder] = useState<FolderFilter>("all")
    const [tag, setTag] = useState<string | null>(null)

    const visibleInFolder = (id: number) => videos.filter((video) => video.folderId === id).length
    const looseCount = videos.filter((video) => video.folderId == null).length
    const shown = videos.filter((video) => {
        if (folder === "loose" && video.folderId != null) return false
        if (typeof folder === "number" && video.folderId !== folder) return false
        if (tag && !video.tags.includes(tag)) return false
        return true
    })
    const activeFolder = typeof folder === "number" ? folders.find((item) => item.id === folder) ?? null : null
    const filtered = folder !== "all" || tag !== null || searching
    const videoCount = (count: number) => t(count === 1 ? "common.videoCount.one" : "common.videoCount.other", { count })

    return (
        <div className="flex flex-col gap-10">
            <section aria-labelledby="folders-heading">
                <div className="mb-3 flex items-baseline justify-between gap-4">
                    <h2 id="folders-heading" className="text-sm font-semibold">{t("menu.folders")}</h2>
                    <Link href={ROUTES.folders} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                        {t("media.content.manageFolders")}
                    </Link>
                </div>
                <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                    <FolderTile
                        label={t("media.content.allVideos")}
                        detail={videoCount(videos.length)}
                        icon={FolderClosed}
                        selected={folder === "all"}
                        onSelect={() => setFolder("all")}
                    />
                    {looseCount > 0 && folders.length > 0 ? (
                        <FolderTile
                            label={t("home.notInFolder")}
                            detail={videoCount(looseCount)}
                            icon={FolderClosed}
                            selected={folder === "loose"}
                            onSelect={() => setFolder("loose")}
                        />
                    ) : null}
                    {folders.map((item) => (
                        <FolderTile
                            key={item.id}
                            label={item.name}
                            detail={item.locked
                                ? t("media.content.noAccess")
                                : `${videoCount(visibleInFolder(item.id))}, ${t(`folderVisibility.${item.visibility}.label`).toLowerCase()}`}
                            icon={item.locked ? Lock : FOLDER_ICONS[item.visibility]}
                            selected={folder === item.id}
                            locked={item.locked}
                            onSelect={() => setFolder(folder === item.id ? "all" : item.id)}
                        />
                    ))}
                </div>
            </section>

            <section aria-labelledby="videos-heading">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                    <h2 id="videos-heading" className="text-sm font-semibold">
                        {activeFolder ? activeFolder.name : folder === "loose" ? t("home.notInFolder") : t("media.content.allVideos")}{" "}
                        <span className="ml-2 font-normal tabular-nums text-muted-foreground">{shown.length}</span>
                    </h2>
                    <div className="flex items-center gap-2">
                        {tag ? (
                            <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => setTag(null)} aria-label={t("explore.clearTag", { tag })}>
                                <TagText name={tag} className="font-medium" />
                                <X />
                            </Button>
                        ) : null}
                        {activeFolder ? (
                            <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
                                <Link href={ROUTES.folder(activeFolder.publicId)}>{t("home.openFolder")}</Link>
                            </Button>
                        ) : null}
                    </div>
                </div>

                {shown.length > 0 ? (
                    <ul className="divide-y">
                        {shown.map((video) => (
                            <VideoRow
                                key={video.id}
                                video={video}
                                activeTag={tag}
                                onTag={(next) => setTag((current) => (current === next ? null : next))}
                            />
                        ))}
                    </ul>
                ) : filtered ? (
                    <div className="py-12">
                        <p className="font-medium">{t("media.content.noMatch.title")}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{t("media.content.noMatch.body")}</p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-4"
                            onClick={() => {
                                setFolder("all")
                                setTag(null)
                            }}
                        >
                            {t("media.content.showAll")}
                        </Button>
                    </div>
                ) : (
                    <div className="py-12">
                        <p className="font-medium">{t("media.content.empty.title")}</p>
                        <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
                            {t("media.content.empty.body")}
                        </p>
                        <Button size="sm" className="mt-4" asChild>
                            <Link href={ROUTES.upload}>
                                <Upload />
                                {t("media.content.uploadVideo")}
                            </Link>
                        </Button>
                    </div>
                )}
            </section>
        </div>
    )
}
