import { VISIBILITY_ICONS } from "@/components/visibility-choice"
import { formatVideoVisibility, VideoVisibility } from "@/lib/video-visibility"

/** Renders an inline icon and label representing a video's visibility scope. */
export function AccessBadgeV1({ visibility }: { visibility: VideoVisibility }) {
    const Icon = VISIBILITY_ICONS[visibility]
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Icon size={14} aria-hidden className="text-muted-foreground" />
            {formatVideoVisibility(visibility)}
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
    const [label, dot] = isProcessing
        ? ["Processing", "bg-[#F5A524]"]
        : isReady
            ? ["Ready", "bg-emerald-500"]
            : ["Not ready", "bg-muted-foreground/50"]
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span aria-hidden className={`size-2 rounded-full ${dot}`} />
            {label}
        </span>
    )
}
