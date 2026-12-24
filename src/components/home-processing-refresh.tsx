"use client"

import { fetchHomeVideoStatuses } from "@/app/action/video-reads"
import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"

const POLL_MS = 3000
const THUMBNAIL_WAIT_MS = 10 * 60 * 1000

type PendingVideo = {
    id: number
    isProcessing: boolean
    thumbnail: string | null
}

type WatchedVideo = PendingVideo & {
    finishedAt: number | null
}

/** Polls `fetchHomeVideoStatuses` for videos still encoding or awaiting thumbnails and refreshes the route when their status changes. */
export function HomeProcessingRefresh({ pending }: { pending: PendingVideo[] }) {
    const router = useRouter()
    const watchedRef = useRef<Map<number, WatchedVideo> | null>(null)

    if (watchedRef.current === null) {
        const watched = new Map<number, WatchedVideo>()
        for (const video of pending) {
            if (!video.isProcessing && video.thumbnail) continue
            watched.set(video.id, {
                id: video.id,
                isProcessing: video.isProcessing,
                thumbnail: video.thumbnail,
                finishedAt: null,
            })
        }
        watchedRef.current = watched
    }

    useEffect(() => {
        const watched = watchedRef.current
        if (!watched || watched.size === 0) return

        let cancelled = false
        let running = false
        let timer = 0

        const tick = async () => {
            if (running || watched.size === 0) return
            running = true
            try {
                const rows = await fetchHomeVideoStatuses([...watched.keys()])
                if (cancelled) return

                let changed = false
                for (const [id, known] of [...watched.entries()]) {
                    const row = rows.find((item) => item.id === id)
                    if (!row) {
                        watched.delete(id)
                        continue
                    }

                    const thumbnail = row.thumbnail ?? null
                    if (row.isProcessing !== known.isProcessing || thumbnail !== known.thumbnail) {
                        changed = true
                        known.isProcessing = row.isProcessing
                        known.thumbnail = thumbnail
                    }

                    if (row.isProcessing) {
                        known.finishedAt = null
                        continue
                    }

                    if (!thumbnail) {
                        known.finishedAt ??= Date.now()
                        if (Date.now() - known.finishedAt >= THUMBNAIL_WAIT_MS) watched.delete(id)
                        continue
                    }

                    watched.delete(id)
                }

                if (changed) router.refresh()
                if (watched.size === 0) clearInterval(timer)
            } catch (error) {
                console.error("Could not refresh home videos", error)
            } finally {
                running = false
            }
        }

        void tick()
        timer = window.setInterval(() => {
            void tick()
        }, POLL_MS)

        return () => {
            cancelled = true
            clearInterval(timer)
        }
    }, [router])

    return null
}
