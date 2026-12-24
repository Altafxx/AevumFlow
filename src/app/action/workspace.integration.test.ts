import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { VideoVisibility } from "@/lib/video-visibility"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string; name: string } },
    cookie: undefined as string | undefined,
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/headers", () => ({
    cookies: async () => ({
        get: (name: string) => (state.cookie ? { name, value: state.cookie } : undefined),
        set: (_name: string, value: string) => {
            state.cookie = value
        },
        delete: () => {
            state.cookie = undefined
        },
    }),
}))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    mailDeliveryAvailable: async () => false,
    sendMail: vi.fn(async () => undefined),
}))
vi.mock("@/lib/minio-client", () => ({
    minioClient: { removeObject: async () => undefined },
}))

type Db = typeof import("@/lib/db-client")["db"]
type Member = Exclude<WorkspaceRole, typeof WorkspaceRole.OWNER>
type TestUser = { id: string; email: string }

let testDb: { root: string; cleanup: () => void }
let db: Db
let invites: typeof import("@/app/action/workspace-invites")
    & typeof import("@/app/action/workspace-members")
    & typeof import("@/app/action/workspace-settings")
let folders: typeof import("@/app/action/folder")
let lib: typeof import("@/lib/workspace")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    invites = {
        ...(await import("@/app/action/workspace-invites")),
        ...(await import("@/app/action/workspace-members")),
        ...(await import("@/app/action/workspace-settings")),
    }
    folders = await import("@/app/action/folder")
    lib = await import("@/lib/workspace")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    vi.restoreAllMocks()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
    state.cookie = undefined
})

async function user(id: string, options: { email?: string; role?: Role } = {}): Promise<TestUser> {
    const email = options.email ?? `${id}@example.test`
    await db.user.create({ data: { id, email, name: id, role: options.role ?? Role.USER } })
    return { id, email }
}

async function personalWorkspace(owner: TestUser) {
    const id = await lib.createPersonalWorkspace(owner.id)
    if (!id) throw new Error("personal workspace was not created")
    return id
}

function signIn(who: TestUser, workspaceId?: string) {
    state.session = { user: { id: who.id, email: who.email, name: who.id } }
    state.cookie = workspaceId
}

async function addMember(workspaceId: string, who: TestUser, role: Member) {
    await db.workspaceMember.create({ data: { workspaceId, userId: who.id, role } })
}

async function membershipRole(workspaceId: string, userId: string) {
    const row = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true },
    })
    return row?.role ?? null
}

async function createInvite(input: { role: string; email?: string }) {
    const result = await invites.createWorkspaceInvite(input)
    if (!("link" in result)) throw new Error(`invite failed: ${"error" in result ? result.error : "unknown"}`)
    return { id: result.id, token: result.link.split("/").pop() as string }
}

/** An owner with a workspace, plus one admin, one admin peer, one member and one viewer. */
async function team() {
    const owner = await user("owner")
    const ws = await personalWorkspace(owner)
    const admin = await user("admin")
    const admin2 = await user("admin2")
    const member = await user("member")
    const viewer = await user("viewer")
    await addMember(ws, admin, WorkspaceRole.ADMIN)
    await addMember(ws, admin2, WorkspaceRole.ADMIN)
    await addMember(ws, member, WorkspaceRole.MEMBER)
    await addMember(ws, viewer, WorkspaceRole.VIEWER)
    return { owner, ws, admin, admin2, member, viewer }
}

describe("invites", () => {
    it("lets admins invite viewers, members and admins, but never owners", async () => {
        await user("owner")
        const ws = await personalWorkspace({ id: "owner", email: "owner@example.test" })
        const admin = await user("admin")
        await addMember(ws, admin, WorkspaceRole.ADMIN)
        signIn(admin, ws)

        expect(await invites.createWorkspaceInvite({ role: WorkspaceRole.OWNER })).toEqual({
            error: "You cannot invite people with that role",
        })
        for (const role of [WorkspaceRole.VIEWER, WorkspaceRole.MEMBER, WorkspaceRole.ADMIN]) {
            expect(await invites.createWorkspaceInvite({ role })).toMatchObject({ ok: true })
        }
    })

    it("does not let members create invites", async () => {
        const t = await team()
        signIn(t.member, t.ws)
        expect(await invites.createWorkspaceInvite({ role: WorkspaceRole.VIEWER })).toEqual({
            error: "You cannot invite people with that role",
        })
    })

    it("stores only a hash of the invite token, expiring in 7 days", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const link = await createInvite({ role: WorkspaceRole.VIEWER })

        const row = await db.workspaceInvite.findUniqueOrThrow({ where: { id: link.id } })
        expect(row.tokenHash).toBe(createHash("sha256").update(link.token).digest("hex"))
        expect(row.tokenHash).not.toBe(link.token)
        expect(row.email).toBeNull()

        const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000
        expect(days).toBeGreaterThan(6.9)
        expect(days).toBeLessThanOrEqual(7)
    })

    it("lets several people use a link invite until it is revoked", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const link = await createInvite({ role: WorkspaceRole.VIEWER })

        const first = await user("first")
        signIn(first)
        expect(await invites.acceptWorkspaceInvite(link.token)).toMatchObject({ ok: true })
        expect(await membershipRole(t.ws, first.id)).toBe(WorkspaceRole.VIEWER)

        const second = await user("second")
        signIn(second)
        expect(await invites.acceptWorkspaceInvite(link.token)).toMatchObject({ ok: true })

        signIn(t.owner, t.ws)
        expect(await invites.revokeWorkspaceInvite(link.id)).toMatchObject({ ok: true })

        const late = await user("late")
        signIn(late)
        expect(await invites.acceptWorkspaceInvite(link.token)).toEqual({
            error: "This invite is invalid or has already been used",
        })
    })

    it("lets an email invite be used only by that address, and only once", async () => {
        const t = await team()
        const invitee = await user("invitee", { email: "invitee@example.test" })
        signIn(t.owner, t.ws)
        const link = await createInvite({ role: WorkspaceRole.MEMBER, email: invitee.email })

        const stranger = await user("stranger")
        signIn(stranger)
        expect(await invites.acceptWorkspaceInvite(link.token)).toEqual({
            error: "This invite was sent to a different email address",
        })

        signIn(invitee)
        expect(await invites.acceptWorkspaceInvite(link.token)).toMatchObject({ ok: true })
        expect(await membershipRole(t.ws, invitee.id)).toBe(WorkspaceRole.MEMBER)
        expect(await invites.acceptWorkspaceInvite(link.token)).toEqual({
            error: "This invite is invalid or has already been used",
        })
    })

    it("rejects expired invites", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const link = await createInvite({ role: WorkspaceRole.VIEWER })
        await db.workspaceInvite.update({
            where: { id: link.id },
            data: { expiresAt: new Date(Date.now() - 1000) },
        })

        expect(await invites.previewWorkspaceInvite(link.token)).toEqual({ status: "expired" })
        const visitor = await user("visitor")
        signIn(visitor)
        expect(await invites.acceptWorkspaceInvite(link.token)).toEqual({
            error: "This invite has expired. Ask for a new one.",
        })
    })

    it("asks signed-out visitors to sign in before accepting", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const link = await createInvite({ role: WorkspaceRole.VIEWER })
        state.session = null
        expect(await invites.acceptWorkspaceInvite(link.token)).toEqual({ error: "Sign in to accept this invite" })
    })
})

describe("changing roles and removing members", () => {
    it("does not let admins promote anyone to owner", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        expect(await invites.changeWorkspaceMemberRole(t.member.id, WorkspaceRole.OWNER)).toEqual({
            error: "You can only change members below your role, up to your own role",
        })
        expect(await membershipRole(t.ws, t.member.id)).toBe(WorkspaceRole.MEMBER)
    })

    it("lets admins promote members up to admin", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        expect(await invites.changeWorkspaceMemberRole(t.member.id, WorkspaceRole.ADMIN)).toMatchObject({ ok: true })
        expect(await membershipRole(t.ws, t.member.id)).toBe(WorkspaceRole.ADMIN)
    })

    it("does not let admins change another admin", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        expect(await invites.changeWorkspaceMemberRole(t.admin2.id, WorkspaceRole.VIEWER)).toEqual({
            error: "You can only change members below your role, up to your own role",
        })
        expect(await membershipRole(t.ws, t.admin2.id)).toBe(WorkspaceRole.ADMIN)
    })

    it("does not let members change roles", async () => {
        const t = await team()
        signIn(t.member, t.ws)
        expect(await invites.changeWorkspaceMemberRole(t.viewer.id, WorkspaceRole.MEMBER)).toEqual({
            error: "You can only change members below your role, up to your own role",
        })
    })

    it("lets admins remove members but not other admins", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        expect(await invites.removeWorkspaceMember(t.member.id)).toMatchObject({ ok: true })
        expect(await membershipRole(t.ws, t.member.id)).toBeNull()
        expect(await invites.removeWorkspaceMember(t.admin2.id)).toEqual({
            error: "You can only remove members below your role",
        })
    })

    it("returns an error when the member is removed before the role change saves", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        const original = db.workspaceMember.update.bind(db.workspaceMember)
        const spy = vi.spyOn(db.workspaceMember, "update").mockImplementationOnce((async (args: Parameters<typeof original>[0]) => {
            await db.workspaceMember.deleteMany({ where: { workspaceId: t.ws, userId: t.member.id } })
            return original(args)
        }) as never)
        try {
            expect(await invites.changeWorkspaceMemberRole(t.member.id, WorkspaceRole.ADMIN)).toEqual({
                error: "That member was not found",
            })
        } finally {
            spy.mockRestore()
        }
    })

    it("stops the owner from leaving, but lets members leave", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        expect(await invites.leaveWorkspace()).toEqual({
            error: "The owner cannot leave. Delete the workspace instead.",
        })

        signIn(t.member, t.ws)
        expect(await invites.leaveWorkspace()).toMatchObject({ ok: true })
        expect(await membershipRole(t.ws, t.member.id)).toBeNull()
    })
})

describe("searching workspace content", () => {
    it("narrows the video list to matches the viewer can already see", async () => {
        const { owner, ws, member } = await team()
        const secret = await db.folder.create({ data: { name: "secret", path: `/${ws}/secret`, ownerId: owner.id, workspaceId: ws } })
        const clip = (title: string, extra: { visibility?: VideoVisibility; folderID?: number; trashedAt?: Date } = {}) =>
            db.video.create({
                data: { title, filename: `${title}.mp4`, path: `/video/${ws}/${title}.json/master.m3u8`, ownerId: owner.id, workspaceId: ws, isProcessing: false, ...extra },
            })
        await clip("beach day")
        await clip("beach private", { visibility: VideoVisibility.PRIVATE })
        await clip("beach secret", { visibility: VideoVisibility.FOLDER, folderID: secret.id })
        await clip("beach trashed", { trashedAt: new Date() })
        await clip("mountain")
        signIn(member, ws)

        const all = await invites.fetchWorkspaceSettings()
        expect(all!.searching).toBe(false)
        expect(all!.videos.map((video) => video.title).sort()).toEqual(["beach day", "mountain"])

        const found = await invites.fetchWorkspaceSettings(new URLSearchParams({ q: "beach" }).toString())
        expect(found!.searching).toBe(true)
        expect(found!.videos.map((video) => video.title)).toEqual(["beach day"])
    })
})

describe("renaming a workspace", () => {
    it("lets the owner rename it", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        signIn(owner, ws)
        expect(await invites.renameWorkspace("Renamed")).toMatchObject({ ok: true })
        expect((await db.workspace.findUniqueOrThrow({ where: { id: ws } })).name).toBe("Renamed")
    })

    it("returns an error when the workspace is deleted before the rename saves", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        signIn(owner, ws)
        const original = db.workspace.update.bind(db.workspace)
        const spy = vi.spyOn(db.workspace, "update").mockImplementationOnce((async (args: Parameters<typeof original>[0]) => {
            await db.workspace.delete({ where: { id: ws } })
            return original(args)
        }) as never)
        try {
            expect(await invites.renameWorkspace("Renamed")).toEqual({ error: "Workspace not found" })
        } finally {
            spy.mockRestore()
        }
    })
})

describe("switching workspaces", () => {
    it("does not let you switch into a workspace you are not in", async () => {
        const t = await team()
        const stranger = await user("stranger")
        await personalWorkspace(stranger)
        signIn(stranger)
        expect(await invites.switchWorkspace(t.ws)).toEqual({ error: "You are not a member of that workspace" })
    })

    it("ignores a saved cookie for a workspace the user is not in", async () => {
        const t = await team()
        const stranger = await user("stranger")
        const own = await personalWorkspace(stranger)
        signIn(stranger, t.ws)

        const nav = await invites.fetchWorkspaceNav()
        expect(nav?.current.id).toBe(own)
    })
})

describe("deleting a workspace", () => {
    async function nameOf(workspaceId: string) {
        return (await db.workspace.findUniqueOrThrow({ where: { id: workspaceId } })).name
    }

    it("only the owner can delete it", async () => {
        const t = await team()
        signIn(t.admin, t.ws)
        expect(await invites.deleteWorkspace(await nameOf(t.ws))).toEqual({
            error: "Only the workspace owner can delete it",
        })
    })

    it("requires the exact workspace name", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        expect(await invites.deleteWorkspace("not the name")).toEqual({
            error: "Type the workspace name exactly to confirm",
        })
        expect(await db.workspace.findUnique({ where: { id: t.ws } })).not.toBeNull()
    })

    it("removes its folders, videos, members and invites, then gives the owner a fresh personal workspace", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const created = await folders.createFolder("Reels")
        if (!("folder" in created)) throw new Error("folder was not created")
        await db.video.create({
            data: { title: "Clip", filename: "clip.mp4", path: `/video/${t.ws}/x.json/master.m3u8`, workspaceId: t.ws, ownerId: t.owner.id, folderID: created.folder.id, isProcessing: false },
        })
        await createInvite({ role: WorkspaceRole.VIEWER })

        expect(await invites.deleteWorkspace(await nameOf(t.ws))).toMatchObject({ ok: true })

        expect(await db.workspace.findUnique({ where: { id: t.ws } })).toBeNull()
        expect(await db.workspaceMember.count({ where: { workspaceId: t.ws } })).toBe(0)
        expect(await db.workspaceInvite.count({ where: { workspaceId: t.ws } })).toBe(0)
        expect(await db.folder.count({ where: { workspaceId: t.ws } })).toBe(0)
        expect(await db.video.count({ where: { workspaceId: t.ws } })).toBe(0)

        signIn(t.owner)
        const nav = await invites.fetchWorkspaceNav()
        expect(nav?.current.id).not.toBe(t.ws)
        expect(nav?.current.name).toBe("owner's workspace")
    })

    it("removes the workspace's files from disk, including older folder-layout directories", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        const created = await folders.createFolder("Reels")
        if (!("folder" in created)) throw new Error("folder was not created")

        const flatDir = join(testDb.root, "data", "vod", t.ws, "vid-1")
        const legacyDir = join(testDb.root, "data", "vod", created.folder.path.replace(/^\//, ""), "vid-2")
        for (const dir of [flatDir, legacyDir]) {
            mkdirSync(dir, { recursive: true })
            writeFileSync(join(dir, "segment.ts"), "segment")
        }

        expect(await invites.deleteWorkspace(await nameOf(t.ws))).toMatchObject({ ok: true })
        expect(existsSync(flatDir)).toBe(false)
        expect(existsSync(legacyDir)).toBe(false)
    })

    it("is blocked while one of its videos is still processing", async () => {
        const t = await team()
        signIn(t.owner, t.ws)
        await db.video.create({
            data: { title: "Busy", filename: "busy.mp4", path: `/video/${t.ws}/busy.json/master.m3u8`, workspaceId: t.ws, ownerId: t.owner.id, isProcessing: true },
        })

        expect(await invites.deleteWorkspace(await nameOf(t.ws))).toEqual({
            error: "Wait for videos in this workspace to finish processing, then try again",
        })
        expect(await db.workspace.findUnique({ where: { id: t.ws } })).not.toBeNull()
    })
})
