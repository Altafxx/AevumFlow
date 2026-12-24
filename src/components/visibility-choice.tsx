"use client"

import { useState } from "react"
import { Folder, Globe, Lock, Plus, Users, X, type LucideIcon } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { VIDEO_VISIBILITY_OPTIONS, VideoVisibility } from "@/lib/video-visibility"

export const VISIBILITY_ICONS: Record<VideoVisibility, LucideIcon> = {
    [VideoVisibility.PUBLIC]: Globe,
    [VideoVisibility.WORKSPACE]: Users,
    [VideoVisibility.FOLDER]: Folder,
    [VideoVisibility.PRIVATE]: Lock,
}

/** Renders a radio group for choosing a video's visibility scope, disabling the Folder option when the video is not in a folder. */
export function VisibilityChoice({
    name,
    value,
    onChange,
    inFolder,
    disabled,
}: {
    name: string
    value: VideoVisibility
    onChange: (value: VideoVisibility) => void
    inFolder: boolean
    disabled?: boolean
}) {
    const { t } = useI18n()
    return (
        <div role="radiogroup" aria-label={t("visibility.whoCanWatch")} className="space-y-1.5">
            {VIDEO_VISIBILITY_OPTIONS.map((option) => {
                const Icon = VISIBILITY_ICONS[option.value]
                const checked = option.value === value
                const unavailable = option.value === VideoVisibility.FOLDER && !inFolder
                return (
                    <label
                        key={option.value}
                        className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${checked ? "border-primary bg-primary/5" : "hover:bg-muted/50"} ${unavailable ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={checked}
                            disabled={unavailable || disabled}
                            onChange={() => onChange(option.value)}
                            className="sr-only"
                        />
                        <Icon size={15} aria-hidden className={`mt-0.5 shrink-0 ${checked ? "text-primary" : "text-muted-foreground"}`} />
                        <span className="min-w-0">
                            <span className="block text-sm font-medium">{t(`visibility.${option.value}.label`)}</span>
                            <span className="block text-xs text-muted-foreground">
                                {unavailable ? t("visibility.folderOnly") : t(`visibility.${option.value}.description`)}
                            </span>
                        </span>
                    </label>
                )
            })}
        </div>
    )
}

/** Renders a tag-style input for adding and removing extra allowed user IDs on a Private video. */
export function AllowedUserIdsField({
    id,
    value,
    onChange,
}: {
    id: string
    value: string[]
    onChange: (value: string[]) => void
}) {
    const { t } = useI18n()
    const [draft, setDraft] = useState("")

    const add = () => {
        const next = draft.trim()
        if (next && !value.includes(next)) onChange([...value, next])
        setDraft("")
    }

    return (
        <div className="space-y-2">
            <label htmlFor={id} className="text-sm font-medium">{t("visibility.allowLabel")}</label>
            <div className="flex gap-2">
                <Input
                    id={id}
                    placeholder={t("visibility.allowPlaceholder")}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault()
                            add()
                        }
                    }}
                />
                <Button type="button" variant="outline" size="icon" onClick={add} aria-label={t("visibility.allowAdd")} disabled={!draft.trim()}>
                    <Plus className="h-4 w-4" />
                </Button>
            </div>
            {value.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                    {value.map((user) => (
                        <li key={user} className="inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-xs">
                            <span className="truncate">{user}</span>
                            <button
                                type="button"
                                onClick={() => onChange(value.filter((item) => item !== user))}
                                aria-label={t("visibility.allowRemove", { user })}
                                className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
