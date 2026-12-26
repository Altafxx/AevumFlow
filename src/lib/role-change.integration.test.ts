import { Role } from "@/lib/permission-map"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let changeUserRole: typeof import("./role-change").changeUserRole

beforeAll(async () => {
    testDb = createTestDatabase()
    ;({ db } = await import("@/lib/db-client"))
    ;({ changeUserRole } = await import("./role-change"))
})

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
})

async function seedUser(email: string, role: Role) {
    return db.user.create({
        data: { email, name: email.split("@")[0], hashedPassword: "hash", role },
    })
}

describe("changeUserRole", () => {
    it("refuses changing your own role", async () => {
        const superAdmin = await seedUser("sa@test.local", Role.SUPER_ADMIN)
        const res = await changeUserRole({
            actorId: superAdmin.id,
            userId: superAdmin.id,
            nextRole: Role.ADMIN,
        })
        expect(res).toEqual({ error: "You cannot change your own role" })
    })

    it("lets an admin promote a user up to ADMIN, but not to SUPER_ADMIN", async () => {
        await seedUser("sa@test.local", Role.SUPER_ADMIN)
        const admin = await seedUser("admin@test.local", Role.ADMIN)
        const user = await seedUser("user@test.local", Role.USER)

        const promoted = await changeUserRole({
            actorId: admin.id,
            userId: user.id,
            nextRole: Role.ADMIN,
        })
        expect(promoted).toEqual({ ok: true, transferred: false })

        const guest = await seedUser("guest@test.local", Role.VIEWER)
        const blocked = await changeUserRole({
            actorId: admin.id,
            userId: guest.id,
            nextRole: Role.SUPER_ADMIN,
        })
        expect("error" in blocked).toBe(true)
    })

    it("prevents an admin from changing an equal or higher role", async () => {
        const sa = await seedUser("sa@test.local", Role.SUPER_ADMIN)
        const admin1 = await seedUser("admin1@test.local", Role.ADMIN)
        const admin2 = await seedUser("admin2@test.local", Role.ADMIN)

        const equal = await changeUserRole({
            actorId: admin1.id,
            userId: admin2.id,
            nextRole: Role.USER,
        })
        expect("error" in equal).toBe(true)

        const higher = await changeUserRole({
            actorId: admin1.id,
            userId: sa.id,
            nextRole: Role.USER,
        })
        expect("error" in higher).toBe(true)
    })

    it("transfers SUPER_ADMIN and demotes the previous super admin to keep exactly one", async () => {
        const sa = await seedUser("sa@test.local", Role.SUPER_ADMIN)
        const admin = await seedUser("admin@test.local", Role.ADMIN)

        const res = await changeUserRole({
            actorId: sa.id,
            userId: admin.id,
            nextRole: Role.SUPER_ADMIN,
        })
        expect(res).toEqual({ ok: true, transferred: true })

        const [oldSa, newSa, superAdminCount] = await Promise.all([
            db.user.findUniqueOrThrow({ where: { id: sa.id }, select: { role: true } }),
            db.user.findUniqueOrThrow({ where: { id: admin.id }, select: { role: true } }),
            db.user.count({ where: { role: Role.SUPER_ADMIN } }),
        ])
        expect(oldSa.role).toBe(Role.ADMIN)
        expect(newSa.role).toBe(Role.SUPER_ADMIN)
        expect(superAdminCount).toBe(1)
    })

    it("refuses role changes if superAdminCount is not 1", async () => {
        const admin = await seedUser("admin@test.local", Role.ADMIN)
        const user = await seedUser("user@test.local", Role.USER)

        const res = await changeUserRole({
            actorId: admin.id,
            userId: user.id,
            nextRole: Role.VIEWER,
        })
        expect(res).toEqual({
            error: "There must be exactly one super admin before this change",
        })
    })
})
