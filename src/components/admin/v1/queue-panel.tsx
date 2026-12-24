"use client"

import { fetchVideoQueue } from "@/app/action/admin-reads"
import { retryVideoProcessing } from "@/app/action/admin-queue"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TableSection } from "./resource-table"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ListOrdered, RotateCcw } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ROUTES } from "@/lib/routes"
import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from "react"
import { displayName, formatCreatedAt } from "./format"
import type { VideoQueueJob } from "./types"

const POLL_MS = 3000

const QueueContext = createContext<VideoQueueJob[]>([])

const STAGE_KEYS = {
    thumbnail: "admin.queue.stage.thumbnail",
    encoding: "admin.queue.stage.encoding",
    preview: "admin.queue.stage.preview",
    manifest: "admin.queue.stage.manifest",
    remuxing: "admin.queue.stage.remuxing",
} as const

function translateQueueStage(stage: string | null, t: ReturnType<typeof useI18n>["t"]): string | null {
    if (!stage) return null
    return stage
        .split(" + ")
        .map((part) => {
            const key = STAGE_KEYS[part.trim().toLowerCase() as keyof typeof STAGE_KEYS]
            return key ? t(key) : part
        })
        .join(" + ")
}

/** Polls `fetchVideoQueue` while the tab is visible and provides the live queue list via React context to admin queue widgets. */
export function QueueLive({
    initial,
    children,
}: {
    initial: VideoQueueJob[]
    children: ReactNode
}) {
    const [jobs, setJobs] = useState(initial)
    const [prevInitial, setPrevInitial] = useState(initial)

    if (initial !== prevInitial) {
        setPrevInitial(initial)
        setJobs(initial)
    }

    useEffect(() => {
        let cancelled = false
        let running = false
        let timer = 0

        const tick = async () => {
            if (running || document.hidden) return
            running = true
            try {
                const next = await fetchVideoQueue()
                if (!cancelled) setJobs(next)
            } catch (error) {
                console.error("Could not refresh the video queue", error)
            } finally {
                running = false
            }
        }

        const start = () => {
            void tick()
            timer = window.setInterval(() => {
                void tick()
            }, POLL_MS)
        }

        const onVisibility = () => {
            clearInterval(timer)
            if (!document.hidden) start()
        }

        start()
        document.addEventListener("visibilitychange", onVisibility)
        return () => {
            cancelled = true
            clearInterval(timer)
            document.removeEventListener("visibilitychange", onVisibility)
        }
    }, [])

    return <QueueContext.Provider value={jobs}>{children}</QueueContext.Provider>
}

/** Displays the current live queue job count inside the Admin → Queue tab trigger. */
export function QueueTabBadge() {
    const jobs = useContext(QueueContext)
    return <Badge variant="secondary">{jobs.length}</Badge>
}

function QueueState({ state }: { state: VideoQueueJob["state"] }) {
    const { t } = useI18n()
    const dot = state === "running" ? "bg-[#F5A524]" : state === "failed" ? "bg-destructive" : "bg-muted-foreground/50"
    return (
        <span className={`inline-flex items-center gap-2 whitespace-nowrap ${state === "failed" ? "text-destructive" : ""}`}>
            <span aria-hidden className={`size-2 rounded-full ${dot}`} />
            {state === "running" ? t("admin.queue.encoding") : state === "failed" ? t("admin.queue.failed") : t("admin.queue.waiting")}
        </span>
    )
}

/** Re-queues a failed video's processing through `retryVideoProcessing` and refreshes the page. */
function RetryButton({ job }: { job: VideoQueueJob }) {
    const { t } = useI18n()
    const router = useRouter()
    const [pending, startTransition] = useTransition()

    const onRetry = () => {
        startTransition(async () => {
            try {
                const result = await retryVideoProcessing(job.id)
                if ("error" in result) {
                    toast.error(result.error)
                    return
                }
                toast.success(t("admin.queue.retryQueued"))
                router.refresh()
            } catch {
                toast.error(t("admin.queue.retryFailed"))
            }
        })
    }

    return (
        <Button type="button" variant="outline" size="sm" aria-label={t("admin.queue.retryName", { title: job.title })} disabled={pending} onClick={onRetry}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t("admin.queue.retry")}
        </Button>
    )
}

/** What the workers are doing right now, refreshed with the queue. */
export function NowEncoding() {
    const { t } = useI18n()
    const jobs = useContext(QueueContext).filter((job) => job.state !== "failed")
    const running = jobs.filter((job) => job.state === "running")
    const waiting = jobs.filter((job) => job.state === "waiting")
    const next = waiting.slice(0, 3)

    if (jobs.length === 0) {
        return (
            <section aria-label={t("admin.queue.nowEncoding")} className="flex items-center gap-3 rounded-xl border px-5 py-4 text-sm">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-emerald-500" />
                <p>
                    <span className="font-medium">{t("admin.queue.idle")}</span>{" "}
                    <span className="text-muted-foreground">{t("admin.queue.idleHint")}</span>
                </p>
            </section>
        )
    }

    return (
        <section aria-labelledby="now-encoding" className="rounded-xl border p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 id="now-encoding" className="font-semibold">{t("admin.queue.nowEncoding")}</h2>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                    {t("admin.queue.running", { count: running.length })}{waiting.length > 0 ? t("admin.queue.waitingSuffix", { count: waiting.length }) : ""}
                </p>
            </div>

            {running.length > 0 ? (
                <ul className="mt-4 space-y-4">
                    {running.map((job) => (
                        <li key={job.id}>
                            <div className="flex items-baseline justify-between gap-4 text-sm">
                                <Link
                                    href={ROUTES.video(job.publicId)}
                                    className="min-w-0 truncate font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {job.title}
                                </Link>
                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                    {translateQueueStage(job.resolution, t) ?? t("admin.queue.preparing")}
                                </span>
                            </div>
                            <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                                <div className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                            </div>
                        </li>
                    ))}
                </ul>
            ) : null}

            {next.length > 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">
                    {t("admin.queue.upNext")}{" "}
                    {next.map((job, index) => (
                        <span key={job.id}>
                            {index > 0 ? ", " : ""}
                            <Link href={ROUTES.video(job.publicId)} className="text-foreground underline-offset-4 hover:underline">
                                {job.title}
                            </Link>
                        </span>
                    ))}
                    {waiting.length > next.length ? t("admin.queue.andMore", { count: waiting.length - next.length }) : ""}.
                </p>
            ) : null}
        </section>
    )
}

/** Renders the Admin → Queue table showing currently encoding and waiting video jobs from `QueueLive`. */
export function QueuePanel() {
    const { t, locale } = useI18n()
    const jobs = useContext(QueueContext)
    const running = jobs.filter((job) => job.state === "running").length
    const waiting = jobs.filter((job) => job.state === "waiting").length
    const processing = t(running === 1 ? "admin.queue.processing.one" : "admin.queue.processing.other", { count: running })
    const hasFailed = jobs.some((job) => job.state === "failed")
    const summary = running + waiting === 0
        ? t("admin.queue.nothing")
        : running > 0 && waiting > 0
            ? t("admin.queue.summaryBoth", { processing, count: waiting })
            : running > 0
                ? processing
                : t(waiting === 1 ? "admin.queue.waitingOnly.one" : "admin.queue.waitingOnly.other", { count: waiting })

    return (
        <TableSection
            description={t("admin.queue.description", { summary })}
        >
                {jobs.length === 0 ? (
                    <Empty>
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <ListOrdered />
                            </EmptyMedia>
                            <EmptyTitle>{t("admin.queue.emptyTitle")}</EmptyTitle>
                            <EmptyDescription>
                                {t("admin.queue.emptyDescription")}
                            </EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>{t("admin.col.status")}</TableHead>
                                <TableHead>{t("admin.col.resolution")}</TableHead>
                                <TableHead>{t("admin.col.title")}</TableHead>
                                <TableHead>{t("admin.col.file")}</TableHead>
                                <TableHead>{t("admin.col.owner")}</TableHead>
                                <TableHead>{t("admin.col.added")}</TableHead>
                                {hasFailed ? <TableHead className="w-28" /> : null}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {jobs.map((job) => (
                                <TableRow key={job.id}>
                                    <TableCell>{job.position ?? "—"}</TableCell>
                                    <TableCell>
                                        <QueueState state={job.state} />
                                    </TableCell>
                                    <TableCell>{displayName(translateQueueStage(job.resolution, t))}</TableCell>
                                    <TableCell>
                                        <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                                            <Link href={ROUTES.video(job.publicId)} className="truncate">
                                                {job.title}
                                            </Link>
                                        </Button>
                                    </TableCell>
                                    <TableCell>
                                        <span className="block max-w-48 truncate text-muted-foreground">
                                            {job.filename}
                                        </span>
                                    </TableCell>
                                    <TableCell>{displayName(job.ownerName)}</TableCell>
                                    <TableCell className="whitespace-nowrap">{formatCreatedAt(job.createdAt, locale)}</TableCell>
                                    {hasFailed ? (
                                        <TableCell className="text-right">
                                            {job.state === "failed" && job.retryable ? <RetryButton job={job} /> : null}
                                        </TableCell>
                                    ) : null}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
        </TableSection>
    )
}
