"use client"

import { fetchVideoQueue } from "@/app/action/admin"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TableSection } from "./resource-table"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ListOrdered } from "lucide-react"
import Link from "next/link"
import { ROUTES } from "@/lib/routes"
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { displayName, formatCreatedAt } from "./format"
import type { VideoQueueJob } from "./types"

const POLL_MS = 3000

const QueueContext = createContext<VideoQueueJob[]>([])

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
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span aria-hidden className={`size-2 rounded-full ${state === "running" ? "bg-[#F5A524]" : "bg-muted-foreground/50"}`} />
            {state === "running" ? "Encoding" : "Waiting"}
        </span>
    )
}

/** What the workers are doing right now, refreshed with the queue. */
export function NowEncoding() {
    const jobs = useContext(QueueContext)
    const running = jobs.filter((job) => job.state === "running")
    const waiting = jobs.filter((job) => job.state === "waiting")
    const next = waiting.slice(0, 3)

    if (jobs.length === 0) {
        return (
            <section aria-label="Now encoding" className="flex items-center gap-3 rounded-xl border px-5 py-4 text-sm">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-emerald-500" />
                <p>
                    <span className="font-medium">Workers are idle.</span>{" "}
                    <span className="text-muted-foreground">New uploads start encoding here as soon as they finish uploading.</span>
                </p>
            </section>
        )
    }

    return (
        <section aria-labelledby="now-encoding" className="rounded-xl border p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 id="now-encoding" className="font-semibold">Now encoding</h2>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                    {running.length} running{waiting.length > 0 ? `, ${waiting.length} waiting` : ""}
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
                                    {job.resolution ?? "Preparing"}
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
                    Up next:{" "}
                    {next.map((job, index) => (
                        <span key={job.id}>
                            {index > 0 ? ", " : ""}
                            <Link href={ROUTES.video(job.publicId)} className="text-foreground underline-offset-4 hover:underline">
                                {job.title}
                            </Link>
                        </span>
                    ))}
                    {waiting.length > next.length ? ` and ${waiting.length - next.length} more` : ""}.
                </p>
            ) : null}
        </section>
    )
}

/** Renders the Admin → Queue table showing currently encoding and waiting video jobs from `QueueLive`. */
export function QueuePanel() {
    const jobs = useContext(QueueContext)
    const running = jobs.filter((job) => job.state === "running").length
    const waiting = jobs.filter((job) => job.state === "waiting").length
    const processing = running === 1 ? "Processing 1 video." : `Processing ${running} videos.`
    const summary = jobs.length === 0
        ? "Nothing is processing right now."
        : running > 0 && waiting > 0
            ? `${processing} ${waiting} waiting.`
            : running > 0
                ? processing
                : waiting === 1
                    ? "1 video is waiting."
                    : `${waiting} videos are waiting.`

    return (
        <TableSection
            description={`The encode and thumbnail workers take the oldest videos first, as many at once as Settings allows. ${summary}`}
        >
                {jobs.length === 0 ? (
                    <Empty>
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <ListOrdered />
                            </EmptyMedia>
                            <EmptyTitle>Queue is empty</EmptyTitle>
                            <EmptyDescription>
                                Uploads that are still processing show up here.
                            </EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Resolution</TableHead>
                                <TableHead>Title</TableHead>
                                <TableHead>File</TableHead>
                                <TableHead>Owner</TableHead>
                                <TableHead>Added</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {jobs.map((job) => (
                                <TableRow key={job.id}>
                                    <TableCell>{job.position}</TableCell>
                                    <TableCell>
                                        <QueueState state={job.state} />
                                    </TableCell>
                                    <TableCell>{displayName(job.resolution)}</TableCell>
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
                                    <TableCell className="whitespace-nowrap">{formatCreatedAt(job.createdAt)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
        </TableSection>
    )
}
