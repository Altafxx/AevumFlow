import path from "node:path"

// The one SQLite file lives in data/sqlite, next to the other runtime data. Docker maps the same
// file to /data/sqlite/data.db. Relative paths resolve against prisma/ (where the schema lives),
// so the host default climbs out to data/.
export const DEFAULT_DATABASE_URL = "file:../data/sqlite/data.db"

/** Resolves a SQLite `file:` URL to an absolute path, anchoring relative URLs to `prisma/` and defaulting to `DEFAULT_DATABASE_URL` when unset. */
export function resolveDatabaseUrl(raw = process.env.DATABASE_URL) {
    const value = raw || DEFAULT_DATABASE_URL
    const location = value.replace(/^file:/, "").split("?")[0]
    if (location.startsWith("///")) return `file:${location.slice(2)}`
    if (path.isAbsolute(location)) return `file:${location}`
    return `file:${path.join(process.cwd(), "prisma", location.replace(/^\.\//, ""))}`
}

