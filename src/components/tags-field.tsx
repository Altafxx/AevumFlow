"use client"

import { useI18n } from "@/components/i18n-provider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { collectVideoTags, extractHashtags, invalidTagTokens, MAX_VIDEO_TAGS, parseTagsInput } from "@/lib/video-tags"

/** Renders `#name` with a quieter hash so a run of tags reads as words rather than punctuation. */
export function TagText({ name, className }: { name: string; className?: string }) {
    return (
        <span className={cn("whitespace-nowrap", className)}>
            <span aria-hidden className="text-muted-foreground/70">#</span>
            {name}
        </span>
    )
}

/**
 * Controlled tags input with a live preview of exactly what will be saved: normalized, deduplicated tags from the field plus
 * any `#hashtags` in `description`, capped at `MAX_VIDEO_TAGS`, with skipped tokens and the cap explained inline.
 */
export function TagsField({
    id,
    value,
    onChange,
    description,
    disabled,
}: {
    id: string
    value: string
    onChange: (value: string) => void
    description?: string | null
    disabled?: boolean
}) {
    const { t } = useI18n()
    const kept = collectVideoTags(value, description)
    const fromField = new Set(parseTagsInput(value))
    const total = collectVideoTags(value, description, Number.POSITIVE_INFINITY).length
    const skipped = invalidTagTokens(value)
    const fromDescription = extractHashtags(description).some((tag) => !fromField.has(tag))
    const previewId = `${id}-preview`

    return (
        <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor={id}>{t("tags.label")}</Label>
                <span className={cn("text-xs tabular-nums", total > MAX_VIDEO_TAGS ? "text-destructive" : "text-muted-foreground")}>
                    {t("tags.count", { kept: kept.length, max: MAX_VIDEO_TAGS })}
                </span>
            </div>
            <Input
                id={id}
                value={value}
                placeholder="#tutorial #onboarding"
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                aria-describedby={previewId}
                onChange={(event) => onChange(event.target.value)}
            />
            <div id={previewId} className="space-y-1 text-xs text-muted-foreground" aria-live="polite">
                {kept.length > 0 ? (
                    <p className="flex flex-wrap gap-x-2.5 gap-y-1">
                        <span>{t("tags.savesAs")}</span>
                        {kept.map((tag) => (
                            <TagText
                                key={tag}
                                name={tag}
                                className={fromField.has(tag) ? "font-medium text-foreground" : "italic"}
                            />
                        ))}
                    </p>
                ) : (
                    <p>{t("tags.hint")}</p>
                )}
                {fromDescription ? <p>{t("tags.fromDescription")}</p> : null}
                {skipped.length > 0 ? (
                    <p className="text-destructive">
                        {t("tags.skipped", { tokens: skipped.map((token) => `“${token}”`).join(", ") })}
                    </p>
                ) : null}
                {total > MAX_VIDEO_TAGS ? (
                    <p className="text-destructive">{t("tags.cap", { max: MAX_VIDEO_TAGS })}</p>
                ) : null}
            </div>
        </div>
    )
}
