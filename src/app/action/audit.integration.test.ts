import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { AuditScope } from "@/generated/prisma/enums"
import { Role } from "@/lib/permission-map"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    workspaceCookie: undefined as string | undefined,
}))

vi.mock("next/headers", () => ({
    cookies: async () => ({
        get: () => (state.workspaceCookie ? { value: state.workspaceCookie } : undefined),
        set: () => undefined,
        delete: () => undefined,
    }),
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))

type Db = typeof import("@/lib/db-client")["db"]
let testDb: { root: string; cleanup: () => void }
let db: Db
let auditLog: typeof import("@/lib/audit-log")
let auditReads: typeof import("@/app/action/audit-reads")
let rowRetention: typeof import("@/lib/row-retention")
let workspaces: typeof import("@/lib/workspace")

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    auditLog = await import("@/lib/audit-log")
    auditReads = await import("@/app/action/audit-reads")
    rowRetention = await import("@/lib/row-retention")
    workspaces = await import("@/lib/workspace")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
    state.workspaceCookie = undefined
})

async function createUser(id: string, role: Role) {
    const user = await db.user.create({ data: { id, email: `${id}@example.test`, name: id, role } })
    const workspaceId = await workspaces.createPersonalWorkspace(user.id)
    if (!workspaceId) throw new Error("workspace was not created")
    return { ...user, workspaceId }
}

function signIn(user: { id: string; email: string | null }) {
    state.session = { user: { id: user.id, email: user.email ?? "" } }
}

describe("audit log", () => {
    it("enforces strict visibility across User, Workspace, and Admin views", async () => {
        const admin = await createUser("aud-admin", Role.ADMIN)
        const owner = await createUser("aud-owner", Role.USER)
        const member = await createUser("aud-member", Role.USER)
        await db.workspaceMember.create({
            data: { workspaceId: owner.workspaceId, userId: member.id, role: WorkspaceRole.MEMBER },
        })

        await auditLog.recordAuditLog({
            scope: AuditScope.USER,
            action: "auth.login",
            actorId: owner.id,
            actorLabel: owner.email,
        })
        await auditLog.recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "video.upload",
            actorId: member.id,
            actorLabel: member.email,
            workspaceId: owner.workspaceId,
            targetType: "video",
            targetLabel: "Demo clip",
        })
        await auditLog.recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.user_ban",
            actorId: admin.id,
            actorLabel: admin.email,
            targetType: "user",
            targetId: member.id,
        })

        // Signed-out visitor is refused everywhere
        expect(await auditReads.fetchUserAuditLogs()).toEqual({ error: expect.any(String) })
        expect(await auditReads.fetchWorkspaceAuditLogs()).toEqual({ error: expect.any(String) })
        expect(await auditReads.fetchAdminAuditLogs()).toEqual({ error: expect.any(String) })

        // User view: owner sees only their own event
        signIn(owner)
        state.workspaceCookie = owner.workspaceId
        const ownerPersonal = await auditReads.fetchUserAuditLogs()
        expect("rows" in ownerPersonal && ownerPersonal.rows.map((r) => r.action)).toEqual(["auth.login"])

        // Workspace view: owner sees only events in their workspace
        const ownerWs = await auditReads.fetchWorkspaceAuditLogs()
        expect("rows" in ownerWs && ownerWs.rows.map((r) => r.action)).toEqual(["video.upload"])

        // Non-staff is refused admin view
        expect(await auditReads.fetchAdminAuditLogs()).toEqual({ error: expect.any(String) })

        // Workspace Member is refused workspace audit view
        signIn(member)
        state.workspaceCookie = owner.workspaceId
        expect(await auditReads.fetchWorkspaceAuditLogs()).toEqual({ error: expect.any(String) })

        // Admin view: staff sees all 3 events and can filter by scope
        signIn(admin)
        const all = await auditReads.fetchAdminAuditLogs(0, "ALL")
        expect("rows" in all && all.total).toBe(3)
        const adminOnly = await auditReads.fetchAdminAuditLogs(0, AuditScope.ADMIN)
        expect("rows" in adminOnly && adminOnly.rows.map((r) => r.action)).toEqual(["admin.user_ban"])
    })

    it("shows current names, keeps deleted-account snapshots for staff only, and hides IPs from workspace admins", async () => {
        const admin = await createUser("aud-staff", Role.ADMIN)
        const owner = await createUser("aud-wsowner", Role.USER)
        const member = await createUser("aud-leaver", Role.USER)
        await db.workspaceMember.create({
            data: { workspaceId: owner.workspaceId, userId: member.id, role: WorkspaceRole.MEMBER },
        })

        await auditLog.recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.user_role_change",
            actorId: admin.id,
            targetType: "user",
            targetId: owner.id,
            metadata: { role: "VIEWER" },
        })
        await auditLog.recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "video.upload",
            actorId: member.id,
            workspaceId: owner.workspaceId,
            targetType: "video",
            targetId: 999,
            targetLabel: "Old clip",
            ip: "203.0.113.9",
        })

        const stored = await db.auditLog.findFirstOrThrow({ where: { action: "admin.user_role_change" } })
        expect(stored.actorLabel).toBe(admin.email)
        expect(stored.targetLabel).toBe(owner.email)

        await db.user.update({ where: { id: owner.id }, data: { name: "Renamed Owner" } })
        await db.workspaceMember.deleteMany({ where: { userId: member.id } })
        await db.workspace.delete({ where: { id: member.workspaceId } })
        await db.user.delete({ where: { id: member.id } })

        signIn(admin)
        const adminView = await auditReads.fetchAdminAuditLogs(0, "ALL")
        if ("error" in adminView) throw new Error(adminView.error)
        const roleRow = adminView.rows.find((row) => row.action === "admin.user_role_change")!
        expect(roleRow).toMatchObject({ actorName: "aud-staff", isSelf: true, targetName: "Renamed Owner" })
        const uploadRow = adminView.rows.find((row) => row.action === "video.upload")!
        expect(uploadRow).toMatchObject({ actorName: member.email, targetName: "Old clip", ip: "203.0.113.9" })
        expect(uploadRow).not.toHaveProperty("actorLabel")

        signIn(owner)
        state.workspaceCookie = owner.workspaceId
        const workspaceView = await auditReads.fetchWorkspaceAuditLogs()
        if ("error" in workspaceView) throw new Error(workspaceView.error)
        expect(workspaceView.rows).toEqual([
            expect.objectContaining({ action: "video.upload", actorName: null, isSelf: false, targetName: "Old clip", ip: null }),
        ])
    })

    it("prunes audit log rows older than the retention window", async () => {
        const now = new Date("2026-12-25T12:00:00Z")
        const oldDate = new Date(now.getTime() - auditLog.AUDIT_LOG_RETENTION_MS - 60_000)
        await db.auditLog.create({ data: { scope: AuditScope.USER, action: "auth.login", createdAt: oldDate } })
        await db.auditLog.create({ data: { scope: AuditScope.USER, action: "auth.logout", createdAt: now } })

        const removed = await rowRetention.pruneStaleRows(now)
        expect(removed.auditLogs).toBe(1)
        const remaining = await db.auditLog.findMany()
        expect(remaining.map((r) => r.action)).toEqual(["auth.logout"])
    })
})
