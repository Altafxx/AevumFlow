"use client"

import Link from "next/link"
import { useState } from "react"
import { ROUTES } from "@/lib/routes"
import { Video, X } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { TagText } from "@/components/tags-field"
import { AccessBadgeV1, VideoStatusBadgeV1 } from "./badges"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminVideo } from "./types"
import { VideoEditDialog } from "./video-edit-dialog"

const VISIBLE_TAGS = 2

/** Renders a video's tags on one line as filter buttons, collapsing the rest into a `+N` count that lists them on hover. */
function TagsCell({ tags, activeTag, onSelect }: { tags: string[]; activeTag: string | null; onSelect: (tag: string) => void }) {
    const { t } = useI18n()
    if (tags.length === 0) return <span className="text-muted-foreground">—</span>
    const shown = tags.slice(0, VISIBLE_TAGS)
    const hidden = tags.slice(VISIBLE_TAGS)
    return (
        <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
            {shown.map((tag) => (
                <button
                    key={tag}
                    type="button"
                    onClick={() => onSelect(tag)}
                    aria-pressed={activeTag === tag}
                    aria-label={t("admin.videos.filterByTag", { tag })}
                    className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:font-medium"
                >
                    <TagText name={tag} />
                </button>
            ))}
            {hidden.length > 0 ? (
                <span className="text-xs tabular-nums text-muted-foreground" title={hidden.map((tag) => `#${tag}`).join(" ")}>
                    +{hidden.length}
                </span>
            ) : null}
        </span>
    )
}

/** Renders the sortable Admin → Videos table with access/status badges, tag filtering, and optional super-admin edit/delete controls. */
export function VideosTableV1({ videos, canManage, searching = false }: { videos: AdminVideo[]; canManage: boolean; searching?: boolean }) {
    const { t, locale } = useI18n()
    const [activeTag, setActiveTag] = useState<string | null>(null)
    const rows = activeTag ? videos.filter((video) => video.tags.includes(activeTag)) : videos

    return (
        <div className="flex flex-col gap-4">
            {activeTag ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                    <p className="text-muted-foreground">
                        {t(rows.length === 1 ? "admin.videos.tagged.one" : "admin.videos.tagged.other", { count: rows.length })}{" "}
                        <TagText name={activeTag} className="font-medium text-foreground" />
                    </p>
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => setActiveTag(null)}>
                        <X />
                        {t("admin.videos.showAll")}
                    </Button>
                </div>
            ) : null}
            <ResourceTableV1
                rows={rows}
                getRowKey={(video) => video.id}
                initialSorting={[{ id: "added", desc: true }]}
                empty={searching
                    ? { title: t("search.noResults.title"), description: t("search.noResults.body"), icon: Video }
                    : { title: t("admin.videos.emptyTitle"), description: t("admin.videos.emptyDescription"), icon: Video }}
                columns={[
                    {
                        id: "title",
                        header: t("admin.col.title"),
                        sortValue: (video) => video.title,
                        cell: (video) => (
                            <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                                <Link href={ROUTES.video(video.publicId)} className="truncate">
                                    {video.title}
                                </Link>
                            </Button>
                        ),
                    },
                    {
                        id: "file",
                        header: t("admin.col.file"),
                        sortValue: (video) => video.filename,
                        cell: (video) => (
                            <span className="block max-w-48 truncate text-muted-foreground">
                                {video.filename}
                            </span>
                        ),
                    },
                    {
                        id: "folder",
                        header: t("admin.col.folder"),
                        sortValue: (video) => video.folderName,
                        cell: (video) => displayName(video.folderName),
                    },
                    {
                        id: "owner",
                        header: t("admin.col.owner"),
                        sortValue: (video) => video.ownerName,
                        cell: (video) => displayName(video.ownerName),
                    },
                    {
                        id: "tags",
                        header: t("admin.col.tags"),
                        sortValue: (video) => video.tags.length || null,
                        cell: (video) => (
                            <TagsCell
                                tags={video.tags}
                                activeTag={activeTag}
                                onSelect={(tag) => setActiveTag((current) => (current === tag ? null : tag))}
                            />
                        ),
                    },
                    {
                        id: "access",
                        header: t("admin.col.access"),
                        sortValue: (video) => video.visibility,
                        cell: (video) => <AccessBadgeV1 visibility={video.visibility} />,
                    },
                    {
                        id: "status",
                        header: t("admin.col.status"),
                        sortValue: (video) => video.isProcessing ? "Processing" : video.isReady ? "Ready" : "Not ready",
                        cell: (video) => (
                            <VideoStatusBadgeV1
                                isProcessing={video.isProcessing}
                                isReady={video.isReady}
                            />
                        ),
                    },
                    {
                        id: "added",
                        header: t("admin.col.added"),
                        className: "whitespace-nowrap",
                        sortValue: (video) => video.createdAt,
                        cell: (video) => formatCreatedAt(video.createdAt, locale),
                    },
                    ...(canManage
                        ? [{
                            id: "edit",
                            header: "",
                            cell: (video: AdminVideo) => <VideoEditDialog video={video} />,
                        }]
                        : []),
                ]}
            />
        </div>
    )
}
