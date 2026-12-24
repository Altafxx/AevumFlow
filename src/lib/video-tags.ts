import { db } from "@/lib/db-client"

export const MAX_VIDEO_TAGS = 10
const TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,29}$/
const HASHTAG_IN_TEXT = /(?:^|[\s,(])#([a-zA-Z0-9][a-zA-Z0-9_-]{0,29})(?=$|[\s,.)!?;:])/g

/** Normalizes a single tag string (stripping any leading `#` and lowercasing), returning null if invalid. */
export function normalizeTag(raw: string): string | null {
    const cleaned = raw.trim().replace(/^#+/, "").toLowerCase()
    return TAG_PATTERN.test(cleaned) ? cleaned : null
}

/** Extracts normalized `#hashtag` names from free-form text such as a video description. */
export function extractHashtags(text: string | null | undefined): string[] {
    if (!text) return []
    const seen = new Set<string>()
    for (const match of text.matchAll(HASHTAG_IN_TEXT)) {
        const tag = normalizeTag(match[1] ?? "")
        if (tag) seen.add(tag)
        if (seen.size >= MAX_VIDEO_TAGS) break
    }
    return [...seen]
}

/** Parses a space- or comma-separated `#tags` input into unique normalized tag names (up to `MAX_VIDEO_TAGS`). */
export function parseTagsInput(input: string | null | undefined): string[] {
    if (!input) return []
    const seen = new Set<string>()
    for (const token of input.split(/[\s,]+/)) {
        const tag = normalizeTag(token)
        if (tag) seen.add(tag)
        if (seen.size >= MAX_VIDEO_TAGS) break
    }
    return [...seen]
}

/** Combines explicit tags from the tags field with any `#hashtags` found in the description, deduplicated up to `MAX_VIDEO_TAGS`. */
export function collectVideoTags(tagsInput?: string | null, description?: string | null): string[] {
    const seen = new Set<string>()
    for (const tag of [...parseTagsInput(tagsInput), ...extractHashtags(description)]) {
        seen.add(tag)
        if (seen.size >= MAX_VIDEO_TAGS) break
    }
    return [...seen]
}

/** Formats normalized tag names as space-separated `#tag` tokens for form inputs. */
export function formatTagsInput(tags: readonly string[]): string {
    return tags.map((tag) => `#${tag}`).join(" ")
}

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
