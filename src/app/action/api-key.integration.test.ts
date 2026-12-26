import { Role } from "@/lib/permission-map"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as { user: { id: string; email: string; name?: string } } | null,
    workspaceCookie: undefined as string | undefined,
}))

vi.mock("next-auth", () => ({
    getServerSession: vi.fn(async () => state.session),
}))
vi.mock("next/headers", () => ({
    cookies: vi.fn(async () => ({ get: () => (state.workspaceCookie ? { value: state.workspaceCookie } : undefined) })),
}))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let actions: typeof import("./api-key")
let viewerForApiKey: typeof import("@/lib/api-key").viewerForApiKey

beforeAll(async () => {
    testDb = createTestDatabase()
    ;({ db } = await import("@/lib/db-client"))
    actions = await import("./api-key")
    ;({ viewerForApiKey } = await import("@/lib/api-key"))
})

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
})

async function seedUser(email: string) {
    return db.user.create({
        data: { email, name: email.split("@")[0], hashedPassword: "hash", role: Role.USER },
    })
}

function signIn(user: { id: string; email: string | null; name: string | null }) {
    state.session = { user: { id: user.id, email: user.email ?? "", name: user.name ?? undefined } }
}

describe("API key server actions", () => {
    it("rejects signed-out callers", async () => {
        expect(await actions.fetchApiKeys()).toEqual({ error: "Sign in to manage API keys" })
        expect(await actions.createApiKey("CI")).toEqual({ error: "Sign in to create an API key" })
        expect(await actions.revokeApiKey("missing")).toEqual({ error: "Sign in to revoke an API key" })
    })

    it("defaults expiry to 3 calendar months and stores null when disableExpiry is true", async () => {
        const user = await seedUser("keys@test.local")
        signIn(user)

        const defaultRes = await actions.createApiKey("Default key")
        expect("secret" in defaultRes).toBe(true)
        if (!("secret" in defaultRes)) return
        expect(defaultRes.apiKey.expiresAt).not.toBeNull()
        const diffDays = (new Date(defaultRes.apiKey.expiresAt!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        expect(diffDays).toBeGreaterThan(80)
        expect(diffDays).toBeLessThan(100)

        const noExpiryRes = await actions.createApiKey("Permanent key", { disableExpiry: true })
        expect("secret" in noExpiryRes).toBe(true)
        if (!("secret" in noExpiryRes)) return
        expect(noExpiryRes.apiKey.expiresAt).toBeNull()
    })

    it("rejects past expiry dates and dates more than 10 years out", async () => {
        const user = await seedUser("dates@test.local")
        signIn(user)

        const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
        const pastRes = await actions.createApiKey("Past", { expiresAt: past })
        expect("error" in pastRes).toBe(true)

        const far = new Date()
        far.setUTCFullYear(far.getUTCFullYear() + 11)
        const farRes = await actions.createApiKey("Too far", { expiresAt: far.toISOString() })
        expect("error" in farRes).toBe(true)
    })

    it("enforces the 10 active key limit while excluding expired and revoked keys", async () => {
        const user = await seedUser("limit@test.local")
        signIn(user)

        const createdIds: string[] = []
        for (let i = 0; i < 10; i++) {
            const res = await actions.createApiKey(`Key ${i + 1}`)
            expect("secret" in res).toBe(true)
            if ("secret" in res) createdIds.push(res.apiKey.id)
        }

        const eleventh = await actions.createApiKey("Key 11")
        expect(eleventh).toEqual({ error: "You can have up to 10 active API keys" })

        // Backdate one key so it is expired — it should no longer count toward the 10 active keys.
        await db.apiKey.update({
            where: { id: createdIds[0] },
            data: { expiresAt: new Date(Date.now() - 60_000) },
        })

        const afterExpiry = await actions.createApiKey("Key after expiry")
        expect("secret" in afterExpiry).toBe(true)

        // Revoking another key also frees a slot.
        const revoked = await actions.revokeApiKey(createdIds[1])
        expect(revoked).toEqual({ message: "API key revoked" })

        const afterRevoke = await actions.createApiKey("Key after revoke")
        expect("secret" in afterRevoke).toBe(true)
    })

    it("viewerForApiKey accepts active keys and rejects expired or revoked keys", async () => {
        const user = await seedUser("verify@test.local")
        signIn(user)

        const res = await actions.createApiKey("Playback key")
        expect("secret" in res).toBe(true)
        if (!("secret" in res)) return

        const activeViewer = await viewerForApiKey(res.secret)
        expect(activeViewer).toEqual({ kind: "user", userId: user.id, role: Role.USER, apiKeyId: res.apiKey.id, allowedOrigin: null })

        // Expire it
        await db.apiKey.update({
            where: { id: res.apiKey.id },
            data: { expiresAt: new Date(Date.now() - 1000) },
        })
        expect(await viewerForApiKey(res.secret)).toBeNull()

        // Un-expire and revoke
        await db.apiKey.update({
            where: { id: res.apiKey.id },
            data: { expiresAt: null },
        })
        expect(await viewerForApiKey(res.secret)).not.toBeNull()

        await actions.revokeApiKey(res.apiKey.id)
        expect(await viewerForApiKey(res.secret)).toBeNull()
    })

    it("updates key name and expiry for the owning user only", async () => {
        const owner = await seedUser("owner@test.local")
        const other = await seedUser("other@test.local")
        signIn(owner)

        const created = await actions.createApiKey("Old name")
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return

        signIn(other)
        const denied = await actions.updateApiKey(created.apiKey.id, "Hijacked", { disableExpiry: true })
        expect(denied).toEqual({ error: "API key not found" })

        signIn(owner)
        const updated = await actions.updateApiKey(created.apiKey.id, "New name", { disableExpiry: true })
        expect(updated).toEqual({ name: "New name", expiresAt: null, allowedOrigin: null })
    })

    it("workspace API keys are isolated from personal keys and resolve as workspace viewers", async () => {
        const owner = await seedUser("ws-owner@test.local")
        const workspace = await db.workspace.create({
            data: {
                name: "Shared Workspace",
                ownerId: owner.id,
                members: { create: { userId: owner.id, role: "OWNER" } },
            },
        })
        signIn(owner)

        const personal = await actions.createApiKey("Personal key")
        expect("secret" in personal).toBe(true)
        const wsKey = await actions.createWorkspaceApiKey("Team key")
        expect("secret" in wsKey).toBe(true)
        if (!("secret" in wsKey)) return

        const personalList = await actions.fetchApiKeys()
        expect("keys" in personalList && personalList.keys?.map((k) => k.name)).toEqual(["Personal key"])

        const wsList = await actions.fetchWorkspaceApiKeys()
        expect("keys" in wsList && wsList.keys?.map((k) => k.name)).toEqual(["Team key"])

        expect(await viewerForApiKey(wsKey.secret)).toEqual({
            kind: "workspace",
            workspaceId: workspace.id,
            apiKeyId: wsKey.apiKey.id,
            allowedOrigin: null,
        })

        // Member cannot manage workspace API keys
        const member = await seedUser("ws-member@test.local")
        await db.workspaceMember.create({
            data: { workspaceId: workspace.id, userId: member.id, role: "MEMBER" },
        })
        signIn(member)
        state.workspaceCookie = workspace.id
        expect(await actions.createWorkspaceApiKey("Nope")).toEqual({
            error: "Only workspace owners and admins can manage workspace API keys",
        })
        state.workspaceCookie = undefined
    })
})
