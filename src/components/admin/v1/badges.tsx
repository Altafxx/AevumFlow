"use client"

import { Ban, Clock } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { VISIBILITY_ICONS } from "@/components/visibility-choice"
import { VideoVisibility } from "@/lib/video-visibility"
import { formatCreatedAt } from "./format"

/** Renders an inline icon and label representing a video's visibility scope. */
export function AccessBadgeV1({ visibility }: { visibility: VideoVisibility }) {
    const { t } = useI18n()
    const Icon = VISIBILITY_ICONS[visibility]
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Icon size={14} aria-hidden className="text-muted-foreground" />
            {t(`visibility.${visibility}.label`)}
        </span>
    )
}

/** Renders a colored status dot and label indicating whether a video is Processing, Ready, or Not ready. */
export function VideoStatusBadgeV1({
    isProcessing,
    isReady,
}: {
    isProcessing: boolean
    isReady: boolean
}) {
    const { t } = useI18n()
    const [label, dot] = isProcessing
        ? [t("admin.status.processing"), "bg-[#F5A524]"]
        : isReady
            ? [t("admin.status.ready"), "bg-emerald-500"]
            : [t("admin.status.notReady"), "bg-muted-foreground/50"]
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span aria-hidden className={`size-2 rounded-full ${dot}`} />
            {label}
        </span>
    )
}

function formatBanRemaining(expiresAt: string): string | null {
    const ms = new Date(expiresAt).getTime() - Date.now()
    if (!Number.isFinite(ms) || ms <= 0) return null
    const hours = Math.ceil(ms / (60 * 60 * 1000))
    if (hours < 1) return "<1h"
    if (hours < 24) return `${hours}h`
    return `${Math.ceil(hours / 24)}d`
}

/** Renders a tinted, icon-led pill distinguishing permanent bans (crimson) from temporary bans (amber with remaining time). */
export function BanStatusBadgeV1({
    banExpiresAt,
    banReason,
    variant = "status",
}: {
    banExpiresAt: string | null
    banReason?: string | null
    /** `"status"` renders `"Banned"` / `"Temp ban"` (for the Users table); `"type"` renders `"Permanent"` / `"Temporary"` (for the Banned tab). */
    variant?: "status" | "type"
}) {
    const { t, locale } = useI18n()
    const temporary = Boolean(banExpiresAt)
    const remaining = banExpiresAt && variant === "status" ? formatBanRemaining(banExpiresAt) : null
    const label = variant === "type"
        ? (temporary ? t("admin.ban.temporary") : t("admin.ban.permanent"))
        : (temporary ? t("admin.ban.tempBan") : t("admin.ban.banned"))
    const title = [
        banExpiresAt ? t("admin.ban.expiresOn", { date: formatCreatedAt(banExpiresAt, locale) }) : t("admin.ban.permanentBan"),
        banReason,
    ].filter(Boolean).join(" — ")

    return (
        <span
            title={title}
            className={
                temporary
                    ? "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25"
                    : "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-500/15 dark:text-red-400 dark:ring-red-400/25"
            }
        >
            {temporary ? <Clock size={12} aria-hidden className="shrink-0" /> : <Ban size={12} aria-hidden className="shrink-0" />}
            <span>{label}</span>
            {remaining ? (
                <span
                    suppressHydrationWarning
                    className="border-l border-amber-700/20 pl-1.5 tabular-nums opacity-80 dark:border-amber-300/25"
                >
                    {remaining}
                </span>
            ) : null}
        </span>
    )
}
