import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

/**
 * Creates a throwaway SQLite database in the OS temp directory, migrates it, and points
 * DATABASE_URL at it. Call this before importing anything that loads `@/lib/db-client`,
 * because the client reads DATABASE_URL once at import time.
 */
export function createTestDatabase() {
    const root = mkdtempSync(join(tmpdir(), "aevumflow-test-"))
    const file = join(root, "test.db")
    const url = `file:${file}`

    // Never run against the app database. The temp directory is the only allowed location.
    if (!file.startsWith(tmpdir())) throw new Error("Refusing to use a database outside the temp directory")

    execFileSync(resolve("node_modules/.bin/prisma"), ["migrate", "deploy"], {
        env: { ...process.env, DATABASE_URL: url },
        stdio: "pipe",
    })
    process.env.DATABASE_URL = url

    return {
        root,
        cleanup: () => rmSync(root, { recursive: true, force: true }),
    }
}

/** Deletes every row from every application table, so each test starts from an empty database. */
export async function clearTables(db: { $queryRawUnsafe: <T>(sql: string) => Promise<T>; $executeRawUnsafe: (sql: string) => Promise<unknown> }) {
    const tables = await db.$queryRawUnsafe<{ name: string }[]>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_prisma%' AND name NOT LIKE 'sqlite_%'",
    )
    await db.$executeRawUnsafe("PRAGMA foreign_keys = OFF")
    for (const { name } of tables) {
        await db.$executeRawUnsafe(`DELETE FROM "${name}"`)
    }
    await db.$executeRawUnsafe("PRAGMA foreign_keys = ON")
}
