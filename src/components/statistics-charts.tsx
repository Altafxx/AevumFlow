"use client"

import Link from "next/link"
import { useMemo, useSyncExternalStore } from "react"
import { ROUTES } from "@/lib/routes"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { formatBytes } from "@/components/admin/v1/format"
import { storageShares, weeklyUploads } from "@/lib/statistics-series"
import { cn } from "@/lib/utils"
import { useI18n } from "@/components/i18n-provider"

const PLAYBACK_AMBER = "#F5A524"
const TRASH_COLOR = "#EF4444"
const STORAGE_COLORS = ["hsl(var(--primary))", PLAYBACK_AMBER, "#14B8A6", "#A855F7", "#06B6D4"]

const subscribe = () => () => {}
let pageLoadedAt: number | null = null
const getPageLoadedAt = () => (pageLoadedAt ??= Date.now())

/** The time the page loaded, or null while rendering on the server. */
function usePageLoadedAt() {
    return useSyncExternalStore(subscribe, getPageLoadedAt, () => null)
}

function ChartFrame({ title, summary, children }: { title: string; summary: string; children: React.ReactNode }) {
    return (
        <section className="min-w-0">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{summary}</p>
            <div className="mt-5">{children}</div>
        </section>
    )
}

function ChartPlaceholder({ className }: { className?: string }) {
    return <div aria-hidden className={cn("rounded-lg bg-muted/40", className)} />
}

/** Renders a 12-week bar chart of video uploads for personal, workspace, and admin statistics pages. */
export function UploadsChart({ createdAt }: { createdAt: string[] }) {
    const { t, locale } = useI18n()
    const now = usePageLoadedAt()
    const uploadsConfig = useMemo(
        () => ({ uploads: { label: t("workspace.charts.uploads"), color: "hsl(var(--primary))" } }) satisfies ChartConfig,
        [t],
    )
    const weekLabel = useMemo(
        () => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }),
        [locale],
    )
    const mounted = now != null
    const weeks = useMemo(
        () => (now != null ? weeklyUploads(createdAt, now, 12) : []),
        [createdAt, now],
    )
    const total = weeks.reduce((sum, week) => sum + week.uploads, 0)
    const data = weeks.map((week) => ({ ...week, label: weekLabel.format(new Date(week.weekStart)) }))

    return (
        <ChartFrame
            title={t("workspace.charts.uploads")}
            summary={!mounted
                ? t("workspace.charts.uploadsIdle")
                : total === 0
                    ? t("workspace.charts.noUploads")
                    : t(total === 1 ? "workspace.charts.uploadsCount.one" : "workspace.charts.uploadsCount.other", { count: total.toLocaleString(locale) })}
        >
            {mounted && total === 0 ? (
                <div className="flex h-56 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                    <Link href={ROUTES.upload} className="underline-offset-4 hover:text-foreground hover:underline">
                        {t("workspace.charts.uploadVideo")}
                    </Link>
                </div>
            ) : mounted ? (
                <ChartContainer config={uploadsConfig} className="aspect-auto h-56 w-full">
                    <BarChart data={data} margin={{ left: -20, right: 4, top: 4 }} accessibilityLayer>
                        <CartesianGrid vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" minTickGap={16} />
                        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} />
                        <ChartTooltip
                            cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                            content={<ChartTooltipContent labelFormatter={(label) => t("workspace.charts.weekOf", { date: String(label) })} />}
                        />
                        <Bar dataKey="uploads" fill="var(--color-uploads)" radius={[4, 4, 0, 0]} maxBarSize={36} />
                    </BarChart>
                </ChartContainer>
            ) : (
                <ChartPlaceholder className="h-56" />
            )}
        </ChartFrame>
    )
}

/** Renders a ranked horizontal bar list of the top 6 most-watched videos by all-time view count. */
export function MostWatchedChart({ videos }: { videos: { id: number; publicId: string; title: string; viewCount: number }[] }) {
    const { t, locale } = useI18n()
    const ranked = useMemo(
        () => videos
            .filter((video) => video.viewCount > 0)
            .sort((a, b) => b.viewCount - a.viewCount)
            .slice(0, 6),
        [videos],
    )
    const top = ranked[0]?.viewCount ?? 0

    return (
        <ChartFrame
            title={t("workspace.charts.mostWatched")}
            summary={ranked.length === 0 ? t("workspace.charts.noViews") : t("workspace.charts.top", { count: ranked.length })}
        >
            {ranked.length === 0 ? (
                <div className="flex h-56 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                    {t("workspace.charts.nothingWatched")}
                </div>
            ) : (
                <ol className="flex flex-col gap-3.5">
                    {ranked.map((video) => (
                        <li key={video.id} className="min-w-0">
                            <div className="flex items-baseline justify-between gap-4 text-sm">
                                <Link
                                    href={ROUTES.video(video.publicId)}
                                    className="min-w-0 truncate underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {video.title}
                                </Link>
                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                    {t(video.viewCount === 1 ? "workspace.charts.viewCount.one" : "workspace.charts.viewCount.other", { count: video.viewCount.toLocaleString(locale) })}
                                </span>
                            </div>
                            <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                                <div
                                    className="h-full rounded-full"
                                    style={{ width: `${Math.max((video.viewCount / top) * 100, 2)}%`, background: PLAYBACK_AMBER }}
                                />
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </ChartFrame>
    )
}

/** Renders a segmented storage usage bar broken down by group (workspace or folder) with trashed bytes shown as a separate red segment. */
export function StorageMeter({
    title,
    entries,
    groupLabel,
    trashedBytes = 0,
}: {
    title: string
    entries: { label: string; bytes: number }[]
    /** What each segment is, for the summary: "workspace", "folder". */
    groupLabel: string
    /** Bytes occupied by trashed videos, shown in a distinct colour. */
    trashedBytes?: number
}) {
    const { t } = useI18n()
    const activeShares = storageShares(entries, 5)
    const activeTotal = activeShares.reduce((sum, share) => sum + share.bytes, 0)
    const trash = Math.max(0, trashedBytes)
    const total = activeTotal + trash
    const shares = [
        ...activeShares.map((share) => ({
            ...share,
            label: share.isOther ? t("workspace.charts.everythingElse") : share.label,
            share: total > 0 ? share.bytes / total : 0,
            isTrash: false,
        })),
        ...(trash > 0
            ? [{ label: t("workspace.charts.trash"), bytes: trash, share: trash / total, isOther: false, isTrash: true }]
            : []),
    ]

    const colorFor = (share: { isOther: boolean; isTrash: boolean }, index: number) => {
        if (share.isTrash) return TRASH_COLOR
        if (share.isOther) return "hsl(var(--muted-foreground) / 0.35)"
        return STORAGE_COLORS[index % STORAGE_COLORS.length]
    }

    const summary = total === 0
        ? t("workspace.charts.nothingStored")
        : trash > 0
            ? t("workspace.charts.storageSummaryTrash", { total: formatBytes(total), group: groupLabel, trash: formatBytes(trash) })
            : t("workspace.charts.storageSummary", { total: formatBytes(total), group: groupLabel })

    return (
        <ChartFrame
            title={title}
            summary={summary}
        >
            {total === 0 ? (
                <div className="h-3 rounded-full bg-muted" />
            ) : (
                <>
                    <div
                        role="img"
                        aria-label={shares.map((share) => `${share.label} ${formatBytes(share.bytes)}`).join(", ")}
                        className="flex h-3 gap-0.5 overflow-hidden rounded-full"
                    >
                        {shares.map((share, index) => (
                            <div
                                key={share.isTrash ? "__trash__" : share.label}
                                className="h-full min-w-1 first:rounded-l-full last:rounded-r-full"
                                style={{
                                    width: `${share.share * 100}%`,
                                    background: colorFor(share, index),
                                }}
                            />
                        ))}
                    </div>
                    <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                        {shares.map((share, index) => (
                            <li key={share.isTrash ? "__trash__" : share.label} className="flex min-w-0 items-center gap-2.5">
                                <span
                                    aria-hidden
                                    className="size-2.5 shrink-0 rounded-full"
                                    style={{ background: colorFor(share, index) }}
                                />
                                <span className={cn("max-w-56 truncate", share.isTrash && "font-medium text-destructive")}>{share.label}</span>
                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                    {formatBytes(share.bytes)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </ChartFrame>
    )
}
