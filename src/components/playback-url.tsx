"use client"
import { ROUTES } from "@/lib/routes"

import { Button } from "@/components/ui/button"
import { useI18n } from "@/components/i18n-provider"
import { Check, Copy } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

/** Displays a video's HLS playback URL with a copy-to-clipboard button and API key usage hint. */
export function PlaybackUrl({ url, requireApiKey = false }: { url: string; requireApiKey?: boolean }) {
    const { t } = useI18n()
    const [copied, setCopied] = useState(false)

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            toast.success(t("media.playback.copied"))
            window.setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error(t("media.playback.copyFailed"))
        }
    }

    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">{t("media.playback.title")}</p>
            <div className="flex items-center gap-2">
                <a
                    href={url}
                    className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm hover:bg-muted/70"
                >
                    {url}
                </a>
                <Button type="button" variant="outline" size="icon" onClick={copy} aria-label={t("media.playback.copyLabel")}>
                    {copied ? <Check /> : <Copy />}
                </Button>
            </div>
            <p className="text-sm text-muted-foreground">
                {requireApiKey
                    ? t("media.playback.keyNeeded.before")
                    : t("media.playback.notPublic.before")}
                <span className="font-mono text-foreground">?key=</span>
                {requireApiKey
                    ? t("media.playback.keyNeeded.after")
                    : t("media.playback.notPublic.after")}
                <Link href={ROUTES.apiKeys} className="font-medium text-foreground underline underline-offset-4">
                    {t("media.playback.createKey")}
                </Link>
            </p>
        </div>
    )
}
