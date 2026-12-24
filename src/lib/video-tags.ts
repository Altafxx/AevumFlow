export const MAX_VIDEO_TAGS = 10
const TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,29}$/
const HASHTAG_IN_TEXT = /(?:^|[\s,(])#([a-zA-Z0-9][a-zA-Z0-9_-]{0,29})(?=$|[\s,.)!?;:])/g

/** Normalizes a single tag string (stripping any leading `#` and lowercasing), returning null if invalid. */
export function normalizeTag(raw: string): string | null {
    const cleaned = raw.trim().replace(/^#+/, "").toLowerCase()
    return TAG_PATTERN.test(cleaned) ? cleaned : null
}

/** Extracts normalized `#hashtag` names from free-form text such as a video description. */
export function extractHashtags(text: string | null | undefined, limit = MAX_VIDEO_TAGS): string[] {
    if (!text) return []
    const seen = new Set<string>()
    for (const match of text.matchAll(HASHTAG_IN_TEXT)) {
        const tag = normalizeTag(match[1] ?? "")
        if (tag) seen.add(tag)
        if (seen.size >= limit) break
    }
    return [...seen]
}

/** Parses a space- or comma-separated `#tags` input into unique normalized tag names (up to `limit`). */
export function parseTagsInput(input: string | null | undefined, limit = MAX_VIDEO_TAGS): string[] {
    if (!input) return []
    const seen = new Set<string>()
    for (const token of input.split(/[\s,]+/)) {
        const tag = normalizeTag(token)
        if (tag) seen.add(tag)
        if (seen.size >= limit) break
    }
    return [...seen]
}

/** Returns the non-empty tokens in a tags input that are not valid tags, so the UI can say why they were skipped. */
export function invalidTagTokens(input: string | null | undefined): string[] {
    if (!input) return []
    return input
        .split(/[\s,]+/)
        .filter((token) => token.replace(/^#+/, "").length > 0 && normalizeTag(token) === null)
}

/** Combines explicit tags from the tags field with any `#hashtags` found in the description, deduplicated up to `limit`. */
export function collectVideoTags(tagsInput?: string | null, description?: string | null, limit = MAX_VIDEO_TAGS): string[] {
    const seen = new Set<string>()
    for (const tag of [...parseTagsInput(tagsInput, limit), ...extractHashtags(description, limit)]) {
        seen.add(tag)
        if (seen.size >= limit) break
    }
    return [...seen]
}

/** Formats normalized tag names as space-separated `#tag` tokens for form inputs. */
export function formatTagsInput(tags: readonly string[]): string {
    return tags.map((tag) => `#${tag}`).join(" ")
}
