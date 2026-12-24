import { db } from "@/lib/db-client"
import { getActor } from "@/lib/access"
import { watchViewerFor } from "@/lib/workspace"
import { canWatchVideo } from "@/lib/watch-access"

/**
 * Loads a video by public ID with its folder, versions, owner, and workspace, returning null when it does not exist or the
 * current actor fails `canWatchVideo` (including trashed videos).
 */
export async function fetchVideoByIDWithAuth(publicId: string) {
    const actor = await getActor()
    const video = await db.video.findUnique({
        where: { publicId },
        include: {
            folder: true,
            versions: true,
            owner: { select: { id: true, name: true, username: true, image: true } },
            workspace: { select: { name: true } },
            allowedUsers: { select: { userId: true } },
            tags: {
                include: { tag: { select: { name: true } } },
                orderBy: { tag: { name: "asc" } },
            },
        },
    })

    if (!video) return null

    const viewer = await watchViewerFor(actor)
    if (!canWatchVideo(viewer, video)) return null
    return video
}
