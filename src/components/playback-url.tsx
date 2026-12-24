"use client"
import { ROUTES } from "@/lib/routes"

import { Button } from "@/components/ui/button"
import { Check, Copy } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

/** Displays a video's HLS playback URL with a copy-to-clipboard button and API key usage hint. */
export function PlaybackUrl({ url, requireApiKey = false }: { url: string; requireApiKey?: boolean }) {
    const [copied, setCopied] = useState(false)

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            toast.success("Playback URL copied")
            window.setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error("Could not copy the playback URL")
        }
    }

    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">Playback URL</p>
            <div className="flex items-center gap-2">
                <a
                    href={url}
                    className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm hover:bg-muted/70"
                >
                    {url}
                </a>
                <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copy playback URL">
                    {copied ? <Check /> : <Copy />}
                </Button>
            </div>
            <p className="text-sm text-muted-foreground">
                {requireApiKey
                    ? "This link needs an API key. Add "
                    : "For a video that is not public, add "}
                <span className="font-mono text-foreground">?key=</span>
                {requireApiKey
                    ? " before opening it. Signing in plays the video on this page, and the link still needs the key. "
                    : " and an API key before opening this link in another player. "}
                <Link href={ROUTES.apiKeys} className="font-medium text-foreground underline underline-offset-4">
                    Create an API key
                </Link>
            </p>
        </div>
    )
}
