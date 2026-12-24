import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

vi.mock("next/headers", () => ({
    headers: async () => new Headers({ "user-agent": "VitestBrowser/1.0", "x-forwarded-for": "203.0.113.10" }),
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let sessions: typeof import("@/lib/user-sessions")

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    sessions = await import("@/lib/user-sessions")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
})

describe("user-sessions", () => {
    it("creates, validates, touches after 5 minutes, and rejects wrong-user or expired sessions", async () => {
        const user = await db.user.create({ data: { email: "sess@example.test" } })
        const other = await db.user.create({ data: { email: "other@example.test" } })
        const t0 = new Date("2026-12-25T00:00:00.000Z")

        const id = await sessions.createUserSession(user.id, t0)
        expect(await sessions.validateAndTouchUserSession(id, user.id, new Date(t0.getTime() + 60_000))).toBe(true)
        expect(await sessions.validateAndTouchUserSession(id, other.id, t0)).toBe(false)

        // Touch after 6 minutes updates lastSeenAt
        const t6 = new Date(t0.getTime() + 6 * 60_000)
        expect(await sessions.validateAndTouchUserSession(id, user.id, t6)).toBe(true)
        const updated = await db.userSession.findUniqueOrThrow({ where: { id } })
        expect(updated.lastSeenAt.getTime()).toBe(t6.getTime())

        // Expired session is rejected
        const pastExpiry = new Date(updated.expiresAt.getTime() + 1000)
        expect(await sessions.validateAndTouchUserSession(id, user.id, pastExpiry)).toBe(false)
    })

    it("lists active sessions with isCurrent and revokes single, other, or all sessions", async () => {
        const user = await db.user.create({ data: { email: "multi@example.test" } })
        const now = new Date("2026-12-25T00:00:00.000Z")

        const s1 = await sessions.createUserSession(user.id, now)
        const s2 = await sessions.createUserSession(user.id, new Date(now.getTime() + 1000))
        const s3 = await sessions.createUserSession(user.id, new Date(now.getTime() + 2000))

        const listed = await sessions.listActiveUserSessions(user.id, s2, new Date(now.getTime() + 3000))
        expect(listed).toHaveLength(3)
        expect(listed.find((s) => s.id === s2)?.isCurrent).toBe(true)
        expect(listed.find((s) => s.id === s1)?.isCurrent).toBe(false)

        expect(await sessions.revokeUserSessionById(user.id, s1)).toBe(true)
        expect(await sessions.validateAndTouchUserSession(s1, user.id, now)).toBe(false)

        const revokedOthers = await sessions.revokeOtherUserSessions(user.id, s2)
        expect(revokedOthers).toBe(1)
        expect(await sessions.validateAndTouchUserSession(s2, user.id, now)).toBe(true)
        expect(await sessions.validateAndTouchUserSession(s3, user.id, now)).toBe(false)

        const revokedAll = await sessions.revokeOtherUserSessions(user.id, null)
        expect(revokedAll).toBe(1)
        expect(await sessions.validateAndTouchUserSession(s2, user.id, now)).toBe(false)
    })
})
