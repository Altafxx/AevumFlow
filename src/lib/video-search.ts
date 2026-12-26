import type { Prisma } from "@/generated/prisma/client"
import { normalizeTag } from "@/lib/video-tags"

export const MAX_SEARCH_LENGTH = 100
export const MAX_SEARCH_WORDS = 10
export const MAX_SEARCH_TAGS = 10
const DAY_MS = 24 * 60 * 60 * 1000
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * A parsed video search. `q` is the raw text box value, `words` the plain words in it, and `tags` the union of its
 * `#hashtags` and any `?tag=` values. `from` and `to` are local calendar days (`YYYY-MM-DD`), and `tz` is the browser's
 * `Date#getTimezoneOffset()` in minutes, so a day means the searcher's day rather than the server's.
 */
export type VideoSearch = {
    q: string | null
    words: string[]
    tags: string[]
    tagParams: string[]
    from: string | null
    to: string | null
    tz: number
}

type SearchParamsInput = URLSearchParams | Record<string, string | string[] | undefined>

function readAll(params: SearchParamsInput, key: string): string[] {
    if (params instanceof URLSearchParams) return params.getAll(key)
    const value = params[key]
    if (value === undefined) return []
    return Array.isArray(value) ? value : [value]
}

function readOne(params: SearchParamsInput, key: string): string | null {
    return readAll(params, key)[0] ?? null
}

/** Returns the value when it is a real calendar date in `YYYY-MM-DD` form, otherwise null. */
function parseDay(value: string | null): string | null {
    const match = value?.trim().match(DATE_PATTERN)
    if (!match) return null
    const [, y, m, d] = match.map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
    return value!.trim()
}

function parseTz(value: string | null): number {
    const tz = Number(value)
    return Number.isInteger(tz) && tz >= -840 && tz <= 720 ? tz : 0
}

/** Parses `q`, `tag`, `from`, `to`, and `tz` from a page's search params, dropping anything invalid instead of failing. */
export function parseVideoSearch(params: SearchParamsInput): VideoSearch {
    const rawQ = readOne(params, "q")?.trim().slice(0, MAX_SEARCH_LENGTH) || null

    const words: string[] = []
    const tags = new Set<string>()
    for (const token of rawQ?.split(/\s+/) ?? []) {
        if (token.startsWith("#")) {
            const tag = normalizeTag(token)
            if (tag) tags.add(tag)
        } else {
            // SQLite LIKE (Prisma `contains`) does not escape `%` and `_`, so they split words instead of acting as wildcards.
            for (const word of token.split(/[%_]+/)) {
                if (word && words.length < MAX_SEARCH_WORDS && !words.includes(word)) words.push(word)
            }
        }
    }

    const tagParams: string[] = []
    for (const raw of readAll(params, "tag")) {
        const tag = normalizeTag(raw)
        if (tag && !tagParams.includes(tag)) tagParams.push(tag)
    }
    for (const tag of tagParams) tags.add(tag)

    let from = parseDay(readOne(params, "from"))
    let to = parseDay(readOne(params, "to"))
    if (from && to && from > to) [from, to] = [to, from]

    return {
        q: rawQ,
        words,
        tags: [...tags].slice(0, MAX_SEARCH_TAGS),
        tagParams: tagParams.slice(0, MAX_SEARCH_TAGS),
        from,
        to,
        tz: from || to ? parseTz(readOne(params, "tz")) : 0,
    }
}

/** Parses a search query string received by a server action; anything that is not a string counts as no search. */
export function parseVideoSearchQuery(query: unknown): VideoSearch {
    return parseVideoSearch(new URLSearchParams(typeof query === "string" ? query.slice(0, 1000) : ""))
}

/** True when the search narrows the list at all. */
export function hasVideoSearch(search: VideoSearch): boolean {
    return search.words.length > 0 || search.tags.length > 0 || search.from !== null || search.to !== null
}

/** The UTC instant at which the local calendar day `day` starts for a browser with offset `tz`. */
function localDayStart(day: string, tz: number): Date {
    const [y, m, d] = day.split("-").map(Number)
    return new Date(Date.UTC(y, m - 1, d) + tz * 60_000)
}

/**
 * Prisma filter for a search: every word must appear in the title or description, the video must carry every tag, and
 * it must be uploaded within the day range (inclusive). Always combine it with the page's own visibility filter.
 * `includeOwner` also matches words against the uploader's name, username, and email, for staff tables only.
 */
export function videoSearchWhere(search: VideoSearch, options: { includeOwner?: boolean } = {}): Prisma.VideoWhereInput {
    const and: Prisma.VideoWhereInput[] = []
    for (const word of search.words) {
        const or: Prisma.VideoWhereInput[] = [{ title: { contains: word } }, { description: { contains: word } }]
        if (options.includeOwner) {
            or.push({ owner: { is: { OR: [{ name: { contains: word } }, { username: { contains: word } }, { email: { contains: word } }] } } })
        }
        and.push({ OR: or })
    }
    for (const tag of search.tags) and.push({ tags: { some: { tag: { name: tag } } } })
    if (search.from || search.to) {
        and.push({
            createdAt: {
                ...(search.from ? { gte: localDayStart(search.from, search.tz) } : {}),
                ...(search.to ? { lt: new Date(localDayStart(search.to, search.tz).getTime() + DAY_MS) } : {}),
            },
        })
    }
    return and.length > 0 ? { AND: and } : {}
}

/** Query string (without `?`) that reproduces a search, for pagination and "Load more" links. Leaves out `page`. */
export function videoSearchQuery(search: VideoSearch, extra: Record<string, string | number | null | undefined> = {}): string {
    const params = new URLSearchParams()
    if (search.q) params.set("q", search.q)
    for (const tag of search.tagParams) params.append("tag", tag)
    if (search.from) params.set("from", search.from)
    if (search.to) params.set("to", search.to)
    if ((search.from || search.to) && search.tz !== 0) params.set("tz", String(search.tz))
    for (const [key, value] of Object.entries(extra)) {
        if (value !== null && value !== undefined && value !== "") params.set(key, String(value))
    }
    return params.toString()
}

/** Builds a `path?query` href for one page of a searched list, omitting `page=1`. */
export function videoSearchHref(path: string, search: VideoSearch, page = 1): string {
    const query = videoSearchQuery(search, { page: page > 1 ? page : null })
    return query ? `${path}?${query}` : path
}
