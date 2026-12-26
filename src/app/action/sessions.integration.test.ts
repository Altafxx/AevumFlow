import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

let mockSession: { user: { id: string }; sessionId?: string } | null = null

vi.mock("next-auth", () => ({
    getServerSession: async () => mockSession,
}))

vi.mock("next/headers", () => ({
    headers: async () => new Headers({ "user-agent": "TestAgent/1.0" }),
    cookies: async () => ({ get: () => undefined }),
}))

vi.mock("next/cache", () => ({
    revalidatePath: () => undefined,
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let sessionActions: typeof import("@/app/action/sessions")
let userSessions: typeof import("@/lib/user-sessions")

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    sessionActions = await import("@/app/action/sessions")
    userSessions = await import("@/lib/user-sessions")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    mockSession = null
})

describe("sessions server actions", () => {
    it("returns empty list and refuses revokes when signed out", async () => {
        expect(await sessionActions.fetchMySessions()).toEqual([])
        expect(await sessionActions.revokeSession("abc")).toHaveProperty("error")
        expect(await sessionActions.revokeOtherSessions()).toHaveProperty("error")
    })

    it("lists own sessions, blocks revoking another user's session, and revokes other own sessions", async () => {
        const alice = await db.user.create({ data: { email: "alice@example.test" } })
        const bob = await db.user.create({ data: { email: "bob@example.test" } })

        const aliceCurrent = await userSessions.createUserSession(alice.id)
        const aliceOther = await userSessions.createUserSession(alice.id)
        const bobSession = await userSessions.createUserSession(bob.id)

        mockSession = { user: { id: alice.id }, sessionId: aliceCurrent }

        const list = await sessionActions.fetchMySessions()
        expect(list).toHaveLength(2)
        expect(list.find((s) => s.id === aliceCurrent)?.isCurrent).toBe(true)

        // Cannot revoke Bob's session
        expect(await sessionActions.revokeSession(bobSession)).toHaveProperty("error")
        expect(await userSessions.validateAndTouchUserSession(bobSession, bob.id)).toBe(true)

        // Revoking other sessions keeps aliceCurrent and revokes aliceOther
        const res = await sessionActions.revokeOtherSessions()
        expect(res).toEqual({ ok: true, count: 1 })
        expect(await userSessions.validateAndTouchUserSession(aliceCurrent, alice.id)).toBe(true)
        expect(await userSessions.validateAndTouchUserSession(aliceOther, alice.id)).toBe(false)
    })
})
