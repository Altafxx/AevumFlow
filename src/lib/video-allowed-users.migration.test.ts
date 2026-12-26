import { readdirSync, readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { join, resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const MIGRATIONS = resolve("prisma/migrations")
const TARGET = "20261222120000_video_allowed_users"

function migrationsBefore(name: string) {
    return readdirSync(MIGRATIONS, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name < name)
        .map((entry) => entry.name)
        .sort()
}

function apply(db: DatabaseSync, name: string) {
    db.exec(readFileSync(join(MIGRATIONS, name, "migration.sql"), "utf8"))
}

let db: DatabaseSync

beforeEach(() => {
    db = new DatabaseSync(":memory:")
    for (const name of migrationsBefore(TARGET)) apply(db, name)
})

afterEach(() => db.close())

function seed() {
    const now = Date.now()
    const user = db.prepare(`INSERT INTO "User" ("id", "email", "name") VALUES (?, ?, ?)`)
    for (const id of ["owner", "friend", "pal"]) user.run(id, `${id}@example.test`, id)
    db.prepare(`INSERT INTO "Workspace" ("id", "name", "ownerId", "createdAt") VALUES ('ws', 'WS', 'owner', ?)`).run(now)

    const video = db.prepare(`INSERT INTO "Video" ("id", "publicId", "title", "filename", "path", "visibility", "allowedUsers", "ownerId", "workspaceId", "createdAt") VALUES (?, ?, ?, 'f.mp4', ?, ?, ?, 'owner', 'ws', ?)`)
    const rows: [number, string, string, string | null][] = [
        [1, "two-friends", "PRIVATE", JSON.stringify(["friend", "pal", "friend"])],
        // Emails and unknown IDs never matched a viewer, so they grant nothing.
        [2, "email-and-ghost", "WORKSPACE", JSON.stringify(["pal@example.test", "ghost", "pal"])],
        [3, "public-ignores-list", "PUBLIC", JSON.stringify(["friend"])],
        [4, "broken-json", "FOLDER", "not-json"],
        [5, "no-list", "PRIVATE", null],
    ]
    for (const [id, title, visibility, allowedUsers] of rows) {
        video.run(id, `pub-${id}`, title, `/video/ws/${id}.json/master.m3u8`, visibility, allowedUsers, now)
    }
}

describe("video allowed users migration", () => {
    it("moves each listed account into the join table, skipping public videos, emails and unknown IDs", () => {
        seed()
        apply(db, TARGET)

        const rows = db.prepare(`SELECT "videoId", "userId" FROM "VideoAllowedUser" ORDER BY "videoId", "userId"`).all()
        expect(rows).toEqual([
            { videoId: 1, userId: "friend" },
            { videoId: 1, userId: "pal" },
            { videoId: 2, userId: "pal" },
        ])
        const { createdAt } = db.prepare(`SELECT "createdAt" FROM "VideoAllowedUser" LIMIT 1`).get() as { createdAt: number }
        expect(Math.abs(createdAt - Date.now())).toBeLessThan(60_000)
    })

    it("keeps every video and drops the old column", () => {
        seed()
        apply(db, TARGET)

        const videos = db.prepare(`SELECT "id", "publicId", "visibility" FROM "Video" ORDER BY "id"`).all()
        expect(videos).toHaveLength(5)
        expect(videos[0]).toEqual({ id: 1, publicId: "pub-1", visibility: "PRIVATE" })
        const columns = (db.prepare(`PRAGMA table_info("Video")`).all() as { name: string }[]).map((column) => column.name)
        expect(columns).not.toContain("allowedUsers")
    })

    it("removes a person's access rows when their account or the video is deleted", () => {
        seed()
        apply(db, TARGET)
        db.exec("PRAGMA foreign_keys = ON")

        db.prepare(`DELETE FROM "User" WHERE "id" = 'pal'`).run()
        db.prepare(`DELETE FROM "Video" WHERE "id" = 1`).run()
        expect(db.prepare(`SELECT "videoId", "userId" FROM "VideoAllowedUser"`).all()).toEqual([])
    })
})
