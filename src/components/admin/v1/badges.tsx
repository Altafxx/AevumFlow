import { VISIBILITY_ICONS } from "@/components/visibility-choice"
import { formatVideoVisibility, VideoVisibility } from "@/lib/video-visibility"

export function AccessBadgeV1({ visibility }: { visibility: VideoVisibility }) {
    const Icon = VISIBILITY_ICONS[visibility]
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Icon size={14} aria-hidden className="text-muted-foreground" />
            {formatVideoVisibility(visibility)}
        </span>
    )
}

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
