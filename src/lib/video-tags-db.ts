import { db } from "@/lib/db-client"
import { MAX_VIDEO_TAGS, normalizeTag } from "@/lib/video-tags"

/** Upserts `Tag` rows and replaces all `VideoTag` links for `videoId` inside a transaction. */
export async function syncVideoTags(videoId: number, tagNames: readonly string[]): Promise<void> {
    const unique = [...new Set(tagNames.map(normalizeTag).filter((t): t is string => t !== null))].slice(0, MAX_VIDEO_TAGS)

    await db.$transaction(async (tx) => {
        await tx.videoTag.deleteMany({ where: { videoId } })
        if (unique.length === 0) return

        const tags = await Promise.all(
            unique.map((name) =>
                tx.tag.upsert({
                    where: { name },
                    update: {},
                    create: { name },
                    select: { id: true },
                }),
            ),
        )
        await tx.videoTag.createMany({
            data: tags.map((tag) => ({ videoId, tagId: tag.id })),
        })
    })
}
