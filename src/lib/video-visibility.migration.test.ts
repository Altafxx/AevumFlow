import { readdirSync, readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { join, resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const MIGRATIONS = resolve("prisma/migrations")
const TARGET = "20261222090000_video_visibility"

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
    for (const id of ["owner", "member", "listed", "outsider"]) user.run(id, `${id}@example.test`, id)

    db.prepare(`INSERT INTO "Workspace" ("id", "name", "ownerId", "createdAt") VALUES ('ws', 'WS', 'owner', ?)`).run(now)
    const member = db.prepare(`INSERT INTO "WorkspaceMember" ("workspaceId", "userId", "role", "createdAt") VALUES ('ws', ?, ?, ?)`)
    member.run("owner", "OWNER", now)
    member.run("member", "MEMBER", now)
    member.run("listed", "VIEWER", now)

    const folder = db.prepare(`INSERT INTO "Folder" ("id", "name", "path", "isPublic", "allowedUsers", "ownerId", "workspaceId", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, 'owner', 'ws', ?, ?)`)
    folder.run(1, "open", "/ws/open", 1, null, now, now)
    // The list names one member by email, and one person outside the workspace.
    folder.run(2, "closed", "/ws/closed", 0, JSON.stringify(["LISTED@example.test", "outsider"]), now, now)
    folder.run(3, "broken", "/ws/broken", 0, "not-json", now, now)

    const video = db.prepare(`INSERT INTO "Video" ("id", "title", "filename", "path", "folderID", "isPublic", "allowedUsers", "ownerId", "workspaceId", "createdAt") VALUES (?, ?, 'f.mp4', ?, ?, ?, ?, 'owner', 'ws', ?)`)
    video.run(1, "public-root", "/video/ws/1.json/master.m3u8", null, 1, null, now)
    video.run(2, "public-in-open", "/video/ws/open/2.json/master.m3u8", 1, 1, null, now)
    video.run(3, "public-in-closed", "/video/ws/closed/3.json/master.m3u8", 2, 1, null, now)
    video.run(4, "private-root", "/video/ws/4.json/master.m3u8", null, 0, JSON.stringify(["listed"]), now)
    video.run(5, "private-in-open", "/video/ws/open/5.json/master.m3u8", 1, 0, null, now)
}

describe("video visibility migration", () => {
    it("keeps public videos public, private videos private, and public videos in private folders with the folder", () => {
        seed()
        apply(db, TARGET)

        const rows = db.prepare(`SELECT "title", "visibility", "allowedUsers", "folderID" FROM "Video" ORDER BY "id"`).all()
        expect(rows).toEqual([
            { title: "public-root", visibility: "PUBLIC", allowedUsers: null, folderID: null },
            { title: "public-in-open", visibility: "PUBLIC", allowedUsers: null, folderID: 1 },
            { title: "public-in-closed", visibility: "FOLDER", allowedUsers: null, folderID: 2 },
            { title: "private-root", visibility: "PRIVATE", allowedUsers: JSON.stringify(["listed"]), folderID: null },
            { title: "private-in-open", visibility: "PRIVATE", allowedUsers: null, folderID: 1 },
        ])
    })

    it("turns old folder audiences into members, only from the folder's workspace", () => {
        seed()
        apply(db, TARGET)

        const members = db.prepare(`SELECT "folderId", "userId" FROM "FolderMember" ORDER BY "folderId", "userId"`).all()
        expect(members).toEqual([
            { folderId: 1, userId: "listed" },
            { folderId: 1, userId: "member" },
            { folderId: 1, userId: "owner" },
            { folderId: 2, userId: "listed" },
            { folderId: 2, userId: "owner" },
            { folderId: 3, userId: "owner" },
        ])
        const { createdAt } = db.prepare(`SELECT "createdAt" FROM "FolderMember" LIMIT 1`).get() as { createdAt: number }
        expect(Math.abs(createdAt - Date.now())).toBeLessThan(60_000)
    })

    it("drops the old folder columns", () => {
        seed()
        apply(db, TARGET)
        const columns = (db.prepare(`PRAGMA table_info("Folder")`).all() as { name: string }[]).map((column) => column.name)
        expect(columns).not.toContain("isPublic")
        expect(columns).not.toContain("allowedUsers")
    })
})
