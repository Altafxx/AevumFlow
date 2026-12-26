import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let retention: typeof import("@/lib/row-retention")

const NOW = new Date("2026-12-24T12:00:00Z")
const minutes = (count: number) => new Date(NOW.getTime() - count * 60 * 1000)
const days = (count: number) => new Date(NOW.getTime() - count * 24 * 60 * 60 * 1000)

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    retention = await import("@/lib/row-retention")
})

afterAll(() => {
    vi.restoreAllMocks()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
})

async function seedUser() {
    await db.user.create({ data: { id: "owner", email: "owner@example.test", name: "owner", username: "owner" } })
    await db.workspace.create({ data: { id: "ws", name: "ws", ownerId: "owner" } })
}

async function seedUserWithVideo() {
    await seedUser()
    return db.video.create({
        data: { title: "v", filename: "v.mp4", path: "/video/ws/v.json/master.m3u8", workspaceId: "ws", ownerId: "owner" },
    })
}

async function session(id: string, values: { expiresAt: Date; revokedAt?: Date | null }) {
    await db.userSession.create({
        data: { id, userId: "owner", expiresAt: values.expiresAt, revokedAt: values.revokedAt ?? null },
    })
}

describe("pruneStaleRows", () => {
    it("removes playback dedupe rows older than the view window and keeps recent ones", async () => {
        const video = await seedUserWithVideo()
        await db.playbackDedupe.createMany({
            data: [
                { videoId: video.id, viewerKey: "old", countedAt: minutes(31) },
                { videoId: video.id, viewerKey: "recent", countedAt: minutes(5) },
            ],
        })

        expect(await retention.pruneStaleRows(NOW)).toMatchObject({ playbackDedupes: 1 })
        expect((await db.playbackDedupe.findMany()).map((row) => row.viewerKey)).toEqual(["recent"])
    })

    it("removes expired sessions and sessions revoked more than 30 days ago, keeping live and recently revoked ones", async () => {
        await seedUser()
        await session("expired", { expiresAt: days(1) })
        await session("revoked-long-ago", { expiresAt: days(-10), revokedAt: days(31) })
        await session("revoked-recently", { expiresAt: days(-10), revokedAt: days(2) })
        await session("live", { expiresAt: days(-10) })

        const removed = await retention.pruneStaleRows(NOW)
        expect(removed.userSessions).toBe(2)
        expect((await db.userSession.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((row) => row.id))
            .toEqual(["live", "revoked-recently"])
    })

    it("removes idle throttle rows and keeps rows whose lock is still running", async () => {
        await db.loginThrottle.createMany({
            data: [
                { key: "ip:idle", failures: 1, windowStart: days(2) },
                { key: "ip:locked", failures: 0, windowStart: days(2), lockedUntil: minutes(-5) },
                { key: "ip:recent", failures: 1, windowStart: minutes(5) },
            ],
        })

        expect(await retention.pruneStaleRows(NOW)).toMatchObject({ loginThrottles: 1 })
        expect((await db.loginThrottle.findMany({ select: { key: true }, orderBy: { key: "asc" } })).map((row) => row.key))
            .toEqual(["ip:locked", "ip:recent"])
    })

    it("does nothing when nothing is stale", async () => {
        await seedUser()
        expect(await retention.pruneStaleRows(NOW)).toEqual({ playbackDedupes: 0, userSessions: 0, loginThrottles: 0, auditLogs: 0 })
    })
})
