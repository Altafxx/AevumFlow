import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { Role } from "@/lib/permission-map"

const state = vi.hoisted(() => ({
    actor: { id: null as string | null, role: null as Role | null },
}))

vi.mock("@/lib/access", () => ({
    getActor: vi.fn(async () => state.actor),
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let accountChange: typeof import("@/lib/account-change")

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    accountChange = await import("@/lib/account-change")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.actor = { id: null, role: null }
})

describe("user profile & username rules", () => {
    it("assigns a UUID username by default and updates first, middle (optional), last name, and DOB", async () => {
        const user = await db.user.create({ data: { email: "alice@example.test", role: Role.USER } })
        expect(user.username).toMatch(/^[0-9a-f-]{36}$/i)

        state.actor = { id: user.id, role: Role.USER }
        const res = await accountChange.updateAccountProfileDetails({
            firstName: "Alice",
            middleName: "Marie",
            lastName: "Wonder",
            dateOfBirth: "1995-05-15",
        })
        expect(res).toMatchObject({
            ok: true,
            settings: {
                firstName: "Alice",
                middleName: "Marie",
                lastName: "Wonder",
                name: "Alice Marie Wonder",
                dateOfBirth: "1995-05-15",
            },
        })

        // Middle name is optional
        const res2 = await accountChange.updateAccountProfileDetails({
            firstName: "Alice",
            middleName: "",
            lastName: "Wonder",
            dateOfBirth: "1995-05-15",
        })
        expect(res2).toMatchObject({
            ok: true,
            settings: { firstName: "Alice", middleName: "", lastName: "Wonder", name: "Alice Wonder" },
        })
    })

    it("enforces unique username, 1/day change cooldown, and 7-day hold before others can claim it", async () => {
        const alice = await db.user.create({ data: { email: "alice@example.test", username: "alice_orig", role: Role.USER } })
        const bob = await db.user.create({ data: { email: "bob@example.test", username: "bob_orig", role: Role.USER } })

        // Alice changes username to alice_new
        state.actor = { id: alice.id, role: Role.USER }
        const changed = await accountChange.updateAccountUsername("Alice_New")
        expect(changed).toMatchObject({ ok: true, settings: { username: "alice_new" } })
        expect(changed.settings?.usernameNextChangeAt).not.toBeNull()

        // Alice cannot change again within 24 hours
        const tooSoon = await accountChange.updateAccountUsername("alice_third")
        expect(tooSoon).toMatchObject({ error: "Username can only be changed once per day" })

        // Bob cannot take Alice's active username
        state.actor = { id: bob.id, role: Role.USER }
        expect(await accountChange.updateAccountUsername("alice_new")).toMatchObject({
            error: "That username is already taken",
        })

        // Bob cannot claim Alice's previous username within 7 days
        expect(await accountChange.updateAccountUsername("alice_orig")).toMatchObject({
            error: "That username was recently used by another account and can be claimed after 7 days",
        })

        // Once 7 days have passed, Bob can claim alice_orig
        await db.previousUsername.update({
            where: { username: "alice_orig" },
            data: { releasedAt: new Date(Date.now() - 1000) },
        })
        const claimed = await accountChange.updateAccountUsername("alice_orig")
        expect(claimed).toMatchObject({ ok: true, settings: { username: "alice_orig" } })
    })

    it("allows signing in with email, username, or @username", async () => {
        const { hash } = await import("bcrypt")
        const { authOptions } = await import("@/lib/auth-options")
        const hashedPassword = await hash("secret123", 4)
        const user = await db.user.create({
            data: {
                email: "loginuser@example.test",
                username: "login_handle",
                hashedPassword,
                emailVerified: new Date(),
                role: Role.USER,
            },
        })

        const credentialsProvider = authOptions.providers.find((provider) => provider.id === "credentials") as {
            options: { authorize: (creds: { email: string; password: string }) => Promise<{ id: string } | null> }
        }
        const authorize = credentialsProvider.options.authorize

        expect(await authorize({ email: "loginuser@example.test", password: "secret123" })).toMatchObject({ id: user.id })
        expect(await authorize({ email: "login_handle", password: "secret123" })).toMatchObject({ id: user.id })
        expect(await authorize({ email: "@Login_Handle", password: "secret123" })).toMatchObject({ id: user.id })
        await expect(authorize({ email: "login_handle", password: "wrong" })).rejects.toThrow("Invalid credentials")
        await expect(authorize({ email: "@no_such_user", password: "secret123" })).rejects.toThrow("Invalid credentials")
    })
})
