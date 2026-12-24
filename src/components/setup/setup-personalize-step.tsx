"use client"

import { useI18n } from "@/components/i18n-provider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HOME_HOVER_OPTIONS, isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import type { TranslationKey } from "@/lib/i18n/messages"
import {
    clampWorkerConcurrency,
    WORKER_CONCURRENCY_MAX,
    WORKER_CONCURRENCY_MIN,
    WORKER_CONCURRENCY_SLIDER_MAX,
} from "@/lib/worker-concurrency"
import { ChevronDown } from "lucide-react"

/** Renders a worker-count slider paired with a number input that clamps custom values to the allowed concurrency range. */
function WorkerConcurrencyField({
    id,
    labelKey,
    customLabelKey,
    value,
    onChange,
}: {
    id: string
    labelKey: TranslationKey
    customLabelKey: TranslationKey
    value: number
    onChange: (value: number) => void
}) {
    const { t } = useI18n()
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <Label htmlFor={id}>{t(labelKey)}</Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                    {t(value === 1 ? "auth.setup.workers.one" : "auth.setup.workers.other", { count: value })}
                </span>
            </div>
            <div className="flex items-center gap-3">
                <input
                    id={id}
                    type="range"
                    min={WORKER_CONCURRENCY_MIN}
                    max={WORKER_CONCURRENCY_SLIDER_MAX}
                    value={Math.min(value, WORKER_CONCURRENCY_SLIDER_MAX)}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                />
                <Input
                    aria-label={t(customLabelKey)}
                    type="number"
                    min={WORKER_CONCURRENCY_MIN}
                    max={WORKER_CONCURRENCY_MAX}
                    value={value}
                    onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) onChange(clampWorkerConcurrency(parsed))
                    }}
                    className="w-20 tabular-nums"
                />
            </div>
        </div>
    )
}

/** Renders the setup wizard's last step: the home hover preview style and the collapsible encode/thumbnail worker settings. */
export function SetupPersonalizeStep({
    hoverPreview,
    onHoverPreviewChange,
    showAdvanced,
    onToggleAdvanced,
    encodeWorkers,
    onEncodeWorkersChange,
    thumbnailWorkers,
    onThumbnailWorkersChange,
}: {
    hoverPreview: HomeHoverPreview
    onHoverPreviewChange: (value: HomeHoverPreview) => void
    showAdvanced: boolean
    onToggleAdvanced: () => void
    encodeWorkers: number
    onEncodeWorkersChange: (value: number) => void
    thumbnailWorkers: number
    onThumbnailWorkersChange: (value: number) => void
}) {
    const { t } = useI18n()
    const selectedHover = HOME_HOVER_OPTIONS.find((option) => option.value === hoverPreview)
    return (
        <div className="space-y-2">
            <Label htmlFor="home-hover">{t("auth.setup.hoverStyle")}</Label>
            <Select
                value={hoverPreview}
                onValueChange={(value) => {
                    if (isHomeHoverPreview(value)) onHoverPreviewChange(value)
                }}
            >
                <SelectTrigger id="home-hover" className="max-w-sm">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {HOME_HOVER_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                            {t(`auth.setup.hover.${option.value}.label`)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{selectedHover ? t(`auth.setup.hover.${selectedHover.value}.description`) : null}</p>

            <div className="border-t pt-4 mt-2">
                <button
                    type="button"
                    onClick={onToggleAdvanced}
                    className="flex w-full items-center justify-between text-sm font-medium text-foreground hover:text-foreground/80"
                    aria-expanded={showAdvanced}
                >
                    <span>{t("auth.setup.advanced")}</span>
                    <ChevronDown
                        className={`h-4 w-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`}
                    />
                </button>
                {showAdvanced && (
                    <div className="mt-4 space-y-4">
                        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                            <WorkerConcurrencyField
                                id="setup-encode-workers"
                                labelKey="auth.setup.encodeWorkers"
                                customLabelKey="auth.setup.customEncodeWorkers"
                                value={encodeWorkers}
                                onChange={onEncodeWorkersChange}
                            />
                            <WorkerConcurrencyField
                                id="setup-thumbnail-workers"
                                labelKey="auth.setup.thumbnailWorkers"
                                customLabelKey="auth.setup.customThumbnailWorkers"
                                value={thumbnailWorkers}
                                onChange={onThumbnailWorkersChange}
                            />
                        </div>
                        <p className="text-sm text-muted-foreground">
                            {t("auth.setup.workersHint")}
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}
