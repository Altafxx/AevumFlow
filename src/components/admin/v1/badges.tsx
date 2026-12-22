import { Badge } from "@/components/ui/badge"
import { formatVideoVisibility, VideoVisibility } from "@/lib/video-visibility"

export function AccessBadgeV1({ visibility }: { visibility: VideoVisibility }) {
    return (
        <Badge variant={visibility === VideoVisibility.PUBLIC ? "secondary" : "outline"}>
            {formatVideoVisibility(visibility)}
        </Badge>
    )
}

export function VideoStatusBadgeV1({
    isProcessing,
    isReady,
}: {
    isProcessing: boolean
    isReady: boolean
}) {
    if (isProcessing) return <Badge variant="secondary">Processing</Badge>
    if (isReady) return <Badge>Ready</Badge>
    return <Badge variant="outline">Not ready</Badge>
}
