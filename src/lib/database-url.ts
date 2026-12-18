import path from "node:path"

// Prisma 6 resolved relative SQLite paths against prisma/, and scripts/docker-start.sh still does.
// The better-sqlite3 adapter resolves them against the working directory, so normalize first.
export function resolveDatabaseUrl(raw = process.env.DATABASE_URL || "file:./data.db") {
    const location = raw.replace(/^file:/, "").split("?")[0]
    if (location.startsWith("///")) return `file:${location.slice(2)}`
    if (path.isAbsolute(location)) return `file:${location}`
    return `file:${path.join(process.cwd(), "prisma", location.replace(/^\.\//, ""))}`
}
