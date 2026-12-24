"use client"

import type { ReactNode } from "react"
import { KeyRound } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { expiryLabel, isExpired } from "@/components/api-keys/api-key-helpers"
import type { ApiKeyRecord } from "@/lib/api-key"
import { relativeTimeLabel } from "@/lib/relative-time"

/** Renders the API key rows with expiry, origin, and usage details, or the empty state when there are no keys. */
export function ApiKeyList({
    keys,
    emptyText,
    renderActions,
}: {
    keys: ApiKeyRecord[]
    emptyText: string
    renderActions: (key: ApiKeyRecord) => ReactNode
}) {
    const { t, locale } = useI18n()

    if (keys.length === 0) {
        return (
            <div className="flex items-center gap-3 rounded-xl border border-dashed px-5 py-6 text-sm text-muted-foreground">
                <KeyRound size={18} aria-hidden className="shrink-0" />
                {emptyText}
            </div>
        )
    }

    return (
        <ul className="-my-3 divide-y">
            {keys.map((key) => {
                const expired = isExpired(key)
                return (
                    <li key={key.id} className="flex items-center gap-4 py-3">
                        <span
                            aria-hidden
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${expired ? "border border-dashed text-muted-foreground" : "bg-muted"}`}
                        >
                            <KeyRound size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="flex min-w-0 items-baseline gap-2">
                                <span className={`truncate font-medium ${expired ? "text-muted-foreground" : ""}`}>{key.name}</span>
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">{key.prefix}…</span>
                            </p>
                            <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground" suppressHydrationWarning>
                                <span className={expired ? "font-medium text-destructive" : undefined}>{expiryLabel(key, t, locale)}</span>
                                {key.allowedOrigin ? <span className="font-mono text-xs">{key.allowedOrigin}</span> : null}
                                <span>{key.useCount === 0 ? t("workspace.keys.neverUsed") : t(key.useCount === 1 ? "workspace.keys.used.one" : "workspace.keys.used.other", { count: key.useCount.toLocaleString(locale) })}</span>
                                {key.lastUsedAt ? <span>{t("workspace.keys.lastUsed", { time: relativeTimeLabel(key.lastUsedAt, undefined, locale).toLowerCase() })}</span> : null}
                            </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                            {renderActions(key)}
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}
