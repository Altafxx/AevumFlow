export const PAGE_SIZE = 24

/** Reads a 1-based `page` query value, falling back to page 1 when it is missing or not a positive integer. */
export function parsePage(value: string | string[] | undefined): number {
    const raw = Array.isArray(value) ? value[0] : value
    const page = Number(raw)
    return Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1
}

/** Prisma `skip` and `take` for one page; `take` fetches one extra row so the caller can tell whether a next page exists. */
export function pageRange(page: number, size = PAGE_SIZE) {
    return { skip: (page - 1) * size, take: size + 1 }
}

/** Trims the probe row fetched by `pageRange` and reports whether a later page exists. */
export function splitPage<T>(rows: T[], size = PAGE_SIZE) {
    return { items: rows.slice(0, size), hasNext: rows.length > size }
}
