"use client"

import { useState, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"
import { toast } from "sonner"
import type { BulkResult } from "@/app/action/admin-bulk"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { MAX_BULK_ROWS } from "./types"

/** A native checkbox that can also show the mixed state, for "some rows on this page are selected". */
export function SelectBox({
    checked,
    indeterminate = false,
    disabled = false,
    label,
    onChange,
}: {
    checked: boolean
    indeterminate?: boolean
    disabled?: boolean
    label: string
    onChange: (checked: boolean) => void
}) {
    return (
        <input
            type="checkbox"
            ref={(element) => {
                if (element) element.indeterminate = indeterminate && !checked
            }}
            checked={checked}
            disabled={disabled}
            aria-label={label}
            onChange={(event) => onChange(event.target.checked)}
            className="size-4 cursor-pointer rounded-sm accent-primary align-middle disabled:cursor-not-allowed disabled:opacity-40"
        />
    )
}

/**
 * Row selection for an admin table, keyed by row ID. Selected IDs whose rows are gone (after a refresh or a bulk action)
 * drop out on their own, so an action never targets rows that are no longer shown.
 */
export function useRowSelection<Row>(rows: Row[], getKey: (row: Row) => string | number) {
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
    const present = new Set(rows.map((row) => String(getKey(row))))
    const selected: ReadonlySet<string> = new Set([...picked].filter((id) => present.has(id)))
    return {
        selected,
        setSelected: setPicked,
        clear: () => setPicked(new Set()),
        selectedRows: rows.filter((row) => selected.has(String(getKey(row)))),
    }
}

/**
 * Runs one bulk action at a time: toasts how many rows changed (and how many were skipped), refreshes the table, and calls
 * `onDone` so the caller can close its dialog and clear the selection.
 */
export function useBulkAction() {
    const { t } = useI18n()
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const run = (
        action: () => Promise<BulkResult>,
        messages: { done: (count: number) => string; skipped: (count: number) => string },
        onDone: () => void,
    ) => {
        startTransition(async () => {
            let result: BulkResult
            try {
                result = await action()
            } catch {
                toast.error(t("admin.bulk.failed"))
                return
            }
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            const skipped = result.skipped > 0 ? messages.skipped(result.skipped) : undefined
            if (result.done > 0) toast.success(messages.done(result.done), { description: skipped })
            else if (skipped) toast.warning(skipped)
            onDone()
            router.refresh()
        })
    }
    return { pending, run }
}

/** Shows how many rows are selected, with the table's bulk actions and a way to clear the selection. */
export function BulkActionBar({
    count,
    onClear,
    children,
    className,
}: {
    count: number
    onClear: () => void
    children: ReactNode
    className?: string
}) {
    const { t } = useI18n()
    const tooMany = count > MAX_BULK_ROWS
    return (
        <div
            role="region"
            aria-label={t("admin.bulk.label")}
            className={cn(
                "sticky top-3 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-l-2 border-l-primary bg-card/95 px-3.5 py-2.5 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/85",
                className,
            )}
        >
            <div className="flex flex-wrap items-center gap-2.5">
                <p className="inline-flex items-center gap-2 text-sm tabular-nums" aria-live="polite">
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary">
                        {t(count === 1 ? "admin.bulk.selected.one" : "admin.bulk.selected.other", { count })}
                    </span>
                    {tooMany ? <span className="font-normal text-destructive">{t("admin.bulk.tooMany", { max: MAX_BULK_ROWS })}</span> : null}
                </p>
                <span aria-hidden className="hidden h-4 w-px bg-border sm:inline-block" />
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground hover:text-foreground" onClick={onClear}>
                    <X />
                    {t("admin.bulk.clear")}
                </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <fieldset disabled={tooMany} className="contents">
                    {children}
                </fieldset>
            </div>
        </div>
    )
}
