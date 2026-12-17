"use client"

import { fetchVideoQueue } from "@/app/action/admin"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ListOrdered } from "lucide-react"
import Link from "next/link"
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { displayName, formatCreatedAt } from "./format"
import type { VideoQueueJob } from "./types"

const POLL_MS = 3000

const QueueContext = createContext<VideoQueueJob[]>([])

export function QueueLive({
    initial,
    children,
}: {
    initial: VideoQueueJob[]
    children: ReactNode
}) {
    const [jobs, setJobs] = useState(initial)

    useEffect(() => {
        setJobs(initial)
    }, [initial])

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

export function QueueTabBadge() {
    const jobs = useContext(QueueContext)
    return <Badge variant="secondary">{jobs.length}</Badge>
}

export function QueuePanel() {
    const jobs = useContext(QueueContext)
    const running = jobs.some((job) => job.state === "running")
    const waiting = jobs.filter((job) => job.state === "waiting").length
    const summary = jobs.length === 0
        ? "Nothing is encoding right now."
        : running && waiting > 0
            ? `Encoding 1 video. ${waiting} waiting.`
            : running
                ? "Encoding 1 video."
                : waiting === 1
                    ? "1 video is waiting. Encoding starts with the oldest."
                    : `${waiting} videos are waiting. Encoding starts with the oldest.`

    return (
        <Card>
            <CardHeader>
                <CardTitle>Queue</CardTitle>
                <CardDescription>
                    Videos are encoded one at a time, oldest first. {summary}
                </CardDescription>
            </CardHeader>
            <CardContent>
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
                                        {job.state === "running" ? (
                                            <Badge>Running</Badge>
                                        ) : (
                                            <Badge variant="secondary">Waiting</Badge>
                                        )}
                                    </TableCell>
                                    <TableCell>{displayName(job.resolution)}</TableCell>
                                    <TableCell>
                                        <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                                            <Link href={`/${job.id}`} className="truncate">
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
            </CardContent>
        </Card>
    )
}
