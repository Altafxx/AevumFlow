"use client"

import { Check, Copy } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { formatWhen } from "@/components/api-keys/api-key-helpers"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ApiKeyRecord } from "@/lib/api-key"

/** Renders the one-time panel that shows a newly created key's secret with copy and done buttons. */
export function ApiKeySecretPanel({
    secret,
    created,
    copied,
    onCopy,
    onDone,
    className,
    warning,
    inputLabel,
}: {
    secret: string
    created: ApiKeyRecord | null
    copied: boolean
    onCopy: () => void
    onDone: () => void
    className: string
    warning: string
    inputLabel: string
}) {
    const { t, locale } = useI18n()

    return (
        <div className={className}>
            <div>
                <p className="font-medium">{t("workspace.keys.copyNow")}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                    {warning}
                    {created?.expiresAt
                        ? ` ${t("workspace.keys.stopsOn", { date: formatWhen(created.expiresAt, t, locale) })}`
                        : ` ${t("workspace.keys.doesntExpire")}`}
                </p>
            </div>
            <div className="flex items-center gap-2">
                <Input readOnly value={secret} className="font-mono" aria-label={inputLabel} onFocus={(event) => event.target.select()} />
                <Button type="button" variant="outline" onClick={onCopy}>
                    {copied ? <Check /> : <Copy />}
                    {copied ? t("workspace.keys.copied") : t("workspace.keys.copy")}
                </Button>
            </div>
            <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onDone}>
                {t("workspace.keys.done")}
            </Button>
        </div>
    )
}
