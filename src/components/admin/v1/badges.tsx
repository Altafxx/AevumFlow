import { Badge } from "@/components/ui/badge"

export function AccessBadgeV1({ isPublic }: { isPublic: boolean }) {
    return (
        <Badge variant={isPublic ? "secondary" : "outline"}>
            {isPublic ? "Public" : "Private"}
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
