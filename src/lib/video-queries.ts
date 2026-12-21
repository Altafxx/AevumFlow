import { db } from "@/lib/db-client"
import { getActor } from "@/lib/access"
import { watchViewerFor } from "@/lib/workspace"
import { canWatchVideo } from "@/lib/watch-access"

export async function fetchVideoByIDWithAuth(id: number) {
    const actor = await getActor()
    const video = await db.video.findUnique({
        where: { id },
        include: {
            folder: true,
            versions: true,
            owner: { select: { id: true, name: true } },
        },
    })

    if (!video) return null

    const viewer = await watchViewerFor(actor)
    if (!canWatchVideo(viewer, video)) return null
    return video
}
