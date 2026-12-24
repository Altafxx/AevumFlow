"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { isVideoVisibility, VIDEO_VISIBILITY_OPTIONS, VideoVisibility } from "@/lib/video-visibility"

/** Renders a dropdown select for choosing a video's visibility scope, disabling Folder when the video is not in a folder. */
export function VisibilitySelect({
    id,
    value,
    onChange,
    inFolder,
    disabled,
}: {
    id?: string
    value: VideoVisibility
    onChange: (value: VideoVisibility) => void
    inFolder: boolean
    disabled?: boolean
}) {
    return (
        <Select
            value={value}
            disabled={disabled}
            onValueChange={(next) => {
                if (isVideoVisibility(next)) onChange(next)
            }}
        >
            <SelectTrigger id={id} aria-label="Who can watch">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {VIDEO_VISIBILITY_OPTIONS.map((option) => (
                    <SelectItem
                        key={option.value}
                        value={option.value}
                        disabled={option.value === VideoVisibility.FOLDER && !inFolder}
                    >
                        <span className="font-medium">{option.label}</span>
                        <span className="ml-2 text-muted-foreground">
                            {option.value === VideoVisibility.FOLDER && !inFolder ? "Only for videos in a folder." : option.description}
                        </span>
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
