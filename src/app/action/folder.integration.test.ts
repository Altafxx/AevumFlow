import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { ROUTES } from "@/lib/routes"
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { VideoVisibility } from "@/lib/video-visibility"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string; name: string } },
    cookie: undefined as string | undefined,
    revalidated: [] as string[],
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
vi.mock("next/cache", () => ({
    revalidatePath: (path: string) => {
        state.revalidated.push(path)
    },
}))
vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    mailDeliveryAvailable: async () => false,
    sendMail: vi.fn(async () => undefined),
}))
vi.mock("@/lib/minio-client", () => ({
    minioClient: { removeObject: async () => undefined },
}))

type Db = typeof import("@/lib/db-client")["db"]
type TestUser = { id: string; email: string }
type Member = Exclude<WorkspaceRole, typeof WorkspaceRole.OWNER>

let testDb: { root: string; cleanup: () => void }
let db: Db
let folders: typeof import("@/app/action/folder")
let lib: typeof import("@/lib/workspace")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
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
    state.revalidated = []
})

async function user(id: string, options: { role?: Role } = {}): Promise<TestUser> {
    const email = `${id}@example.test`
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

async function createFolderAs(who: TestUser, workspaceId: string, name: string) {
    signIn(who, workspaceId)
    const result = await folders.createFolder(name)
    if (!("folder" in result)) throw new Error(`folder failed: ${"error" in result ? result.error : "unknown"}`)
    return result.folder
}

describe("creating folders", () => {
    it("gives a folder a workspace-scoped id without creating storage for it", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Projects")

        expect(folder.path).toMatch(new RegExp(`^/${ws}/[0-9a-f-]{36}$`))
        expect(existsSync(join(testDb.root, "data", "vod", folder.path.replace(/^\//, "")))).toBe(false)
        expect(existsSync(join(testDb.root, "data", "json", folder.path.replace(/^\//, "")))).toBe(false)
    })

    it("rejects a duplicate name in the same workspace, but allows it in another workspace", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        await createFolderAs(owner, ws, "Projects")

        signIn(owner, ws)
        expect(await folders.createFolder("Projects")).toEqual({
            error: "A folder with that name already exists in this workspace",
        })

        const other = await user("other")
        const otherWs = await personalWorkspace(other)
        await createFolderAs(other, otherWs, "Projects")
        expect(await db.folder.count({ where: { name: "Projects" } })).toBe(2)
    })

    it("does not let viewers create folders", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const viewer = await user("viewer")
        await addMember(ws, viewer, WorkspaceRole.VIEWER)

        signIn(viewer, ws)
        expect(await folders.createFolder("Nope")).toEqual({
            error: "You do not have permission to create folders in this workspace",
        })
    })

    it("does not let a guest platform role create folders, even in their own workspace", async () => {
        const guest = await user("guest", { role: Role.VIEWER })
        const ws = await personalWorkspace(guest)

        signIn(guest, ws)
        expect(await folders.createFolder("Nope")).toEqual({
            error: "You do not have permission to create folders in this workspace",
        })
    })
})

describe("listing folders", () => {
    it("lists only the current workspace's folders", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        await createFolderAs(owner, ws, "Mine")

        const other = await user("other")
        const otherWs = await personalWorkspace(other)
        await createFolderAs(other, otherWs, "Theirs")

        signIn(owner, ws)
        const result = await folders.fetchFoldersWithStats()
        expect(result.workspace?.id).toBe(ws)
        expect(result.folders.map((folder) => folder.name)).toEqual(["Mine"])
    })

    it("adds the creator as the first member", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Mine")
        expect(await db.folderMember.findMany({ where: { folderId: folder.id }, select: { userId: true } })).toEqual([{ userId: owner.id }])
    })

    it("hides folders from non-members and shows them locked to the workspace Owner", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const admin = await user("admin")
        const member = await user("member")
        await addMember(ws, admin, WorkspaceRole.ADMIN)
        await addMember(ws, member, WorkspaceRole.MEMBER)
        const adminsFolder = await createFolderAs(admin, ws, "Admin's folder")

        signIn(member, ws)
        expect((await folders.fetchFoldersWithStats()).folders).toEqual([])
        expect(await folders.fetchFolders()).toEqual([])

        signIn(owner, ws)
        expect((await folders.fetchFoldersWithStats()).folders).toEqual([
            expect.objectContaining({ id: adminsFolder.id, locked: true, isCreator: false, canDelete: true, videoCount: 0 }),
        ])
        expect(await folders.fetchFolders()).toEqual([])
        expect(await folders.fetchFolderMembers(adminsFolder.id)).toEqual({ error: "Folder not found" })

        signIn(admin, ws)
        expect((await folders.fetchFoldersWithStats()).folders).toEqual([
            expect.objectContaining({ id: adminsFolder.id, locked: false, isCreator: true, memberCount: 1 }),
        ])
        expect((await folders.fetchFolders()).map((folder) => folder.id)).toEqual([adminsFolder.id])
    })
})

describe("folder members", () => {
    it("lets only the creator add and remove workspace members, and keeps the creator in", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const creator = await user("creator")
        const teammate = await user("teammate")
        const outsider = await user("outsider")
        await addMember(ws, creator, WorkspaceRole.MEMBER)
        await addMember(ws, teammate, WorkspaceRole.MEMBER)
        const folder = await createFolderAs(creator, ws, "Team")

        signIn(owner, ws)
        expect(await folders.addFolderMember(folder.id, owner.id)).toEqual({ error: "Folder not found" })

        signIn(creator, ws)
        expect(await folders.fetchFolderMembers(folder.id)).toMatchObject({
            canManage: true,
            members: [expect.objectContaining({ id: creator.id, isCreator: true })],
            candidates: expect.arrayContaining([expect.objectContaining({ id: owner.id }), expect.objectContaining({ id: teammate.id })]),
        })
        expect(await folders.addFolderMember(folder.id, outsider.id)).toEqual({ error: "Only members of this workspace can join its folders" })
        expect(await folders.addFolderMember(folder.id, teammate.id)).toEqual({ ok: true })
        expect(await folders.addFolderMember(folder.id, teammate.id)).toEqual({ ok: true })
        expect(await folders.removeFolderMember(folder.id, creator.id)).toEqual({ error: "The folder creator stays a member" })

        signIn(teammate, ws)
        const seen = await folders.fetchFolderMembers(folder.id)
        expect(seen).toMatchObject({ canManage: false, candidates: [] })
        expect(await folders.removeFolderMember(folder.id, creator.id)).toEqual({ error: "Only the folder creator or a folder admin can change its members" })
        expect(await folders.addFolderMember(folder.id, owner.id)).toEqual({ error: "Only the folder creator or a folder admin can change its members" })

        signIn(creator, ws)
        expect(await folders.removeFolderMember(folder.id, teammate.id)).toEqual({ ok: true })
        expect(state.revalidated).toContain(ROUTES.folder(folder.publicId))
        expect(await db.folderMember.count({ where: { folderId: folder.id } })).toBe(1)
    })

    it("drops a person's folder memberships when they leave or are removed from the workspace", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const leaver = await user("leaver")
        await addMember(ws, leaver, WorkspaceRole.MEMBER)
        const folder = await createFolderAs(owner, ws, "Shared")
        signIn(owner, ws)
        expect(await folders.addFolderMember(folder.id, leaver.id)).toEqual({ ok: true })

        await lib.leaveWorkspaceRows(ws, leaver.id)
        expect(await db.folderMember.count({ where: { userId: leaver.id } })).toBe(0)
        expect(await db.workspaceMember.count({ where: { workspaceId: ws, userId: leaver.id } })).toBe(0)
    })

    it("lets the folder creator add a folder admin who can manage privacy and regular members, but not admins", async () => {
        const creator = await user("creator")
        const ws = await personalWorkspace(creator)
        const folderAdmin = await user("folder-admin")
        const secondAdmin = await user("second-admin")
        const regular = await user("regular")
        await addMember(ws, folderAdmin, WorkspaceRole.MEMBER)
        await addMember(ws, secondAdmin, WorkspaceRole.MEMBER)
        await addMember(ws, regular, WorkspaceRole.MEMBER)

        const folder = await createFolderAs(creator, ws, "Managed")
        signIn(creator, ws)
        expect(await folders.addFolderMember(folder.id, folderAdmin.id, "ADMIN")).toEqual({ ok: true })
        expect(await folders.addFolderMember(folder.id, secondAdmin.id, "ADMIN")).toEqual({ ok: true })

        // Folder admin can manage privacy and invite/remove regular members
        signIn(folderAdmin, ws)
        expect(await folders.fetchFolderMembers(folder.id)).toMatchObject({ canManage: true, isCreator: false })
        expect(await folders.addFolderMember(folder.id, regular.id)).toEqual({ ok: true })
        expect(await folders.addFolderMember(folder.id, regular.id, "ADMIN")).toEqual({
            error: "Only the folder creator can add folder admins",
        })
        expect(await folders.setFolderMemberRole(folder.id, regular.id, "ADMIN")).toEqual({
            error: "Only the folder creator can change folder admin roles",
        })
        expect(await folders.removeFolderMember(folder.id, secondAdmin.id)).toEqual({
            error: "Only the folder creator can remove a folder admin",
        })
        expect(await folders.removeFolderMember(folder.id, creator.id)).toEqual({
            error: "The folder creator stays a member",
        })
        expect(await folders.removeFolderMember(folder.id, regular.id)).toEqual({ ok: true })
        expect(await folders.updateFolderVisibility(folder.id, "WORKSPACE")).toEqual({
            ok: true,
            visibility: "WORKSPACE",
        })

        // Creator can demote and remove a folder admin
        signIn(creator, ws)
        expect(await folders.setFolderMemberRole(folder.id, folderAdmin.id, "MEMBER")).toEqual({
            ok: true,
            role: "MEMBER",
        })
        expect(await folders.removeFolderMember(folder.id, secondAdmin.id)).toEqual({ ok: true })
    })

    it("stops a creator or folder admin demoted to Viewer from managing the folder, and restores it on promotion", async () => {
        const creator = await user("demoted-creator")
        const ws = await personalWorkspace(creator)
        const folderAdmin = await user("demoted-admin")
        const teammate = await user("teammate-of-demoted")
        await addMember(ws, folderAdmin, WorkspaceRole.MEMBER)
        await addMember(ws, teammate, WorkspaceRole.MEMBER)
        const folder = await createFolderAs(creator, ws, "Viewer gate")
        signIn(creator, ws)
        expect(await folders.addFolderMember(folder.id, folderAdmin.id, "ADMIN")).toEqual({ ok: true })

        const setRole = (userId: string, role: WorkspaceRole) =>
            db.workspaceMember.update({ where: { workspaceId_userId: { workspaceId: ws, userId } }, data: { role } })
        await setRole(creator.id, WorkspaceRole.VIEWER)
        await setRole(folderAdmin.id, WorkspaceRole.VIEWER)

        signIn(creator, ws)
        expect(await folders.fetchFolderMembers(folder.id)).toMatchObject({ canManage: false })
        expect(await folders.fetchFoldersWithStats()).toMatchObject({
            folders: [expect.objectContaining({ id: folder.id, canManage: false, locked: false })],
        })
        expect(await folders.addFolderMember(folder.id, teammate.id)).toMatchObject({ error: expect.any(String) })
        expect(await folders.updateFolderVisibility(folder.id, "WORKSPACE")).toMatchObject({ error: expect.any(String) })
        expect(await folders.setFolderMemberRole(folder.id, folderAdmin.id, "MEMBER")).toMatchObject({ error: expect.any(String) })

        signIn(folderAdmin, ws)
        expect(await folders.fetchFolderMembers(folder.id)).toMatchObject({ canManage: false })
        expect(await folders.updateFolderVisibility(folder.id, "WORKSPACE")).toMatchObject({ error: expect.any(String) })

        await setRole(creator.id, WorkspaceRole.MEMBER)
        signIn(creator, ws)
        expect(await folders.fetchFolderMembers(folder.id)).toMatchObject({ canManage: true })
        expect(await folders.updateFolderVisibility(folder.id, "WORKSPACE")).toEqual({ ok: true, visibility: "WORKSPACE" })
    })
})

describe("deleting and editing folders", () => {
    it("lets members delete only folders they created", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const first = await user("first")
        const second = await user("second")
        await addMember(ws, first, WorkspaceRole.MEMBER)
        await addMember(ws, second, WorkspaceRole.MEMBER)

        const folder = await createFolderAs(first, ws, "First's folder")
        signIn(second, ws)
        expect(await folders.deleteFolder(folder.id)).toEqual({ error: "Permission denied" })

        signIn(first, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: "Folder deleted successfully" })
    })

    it("stops a folder creator who left the workspace from deleting the folder", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const creator = await user("creator")
        await addMember(ws, creator, WorkspaceRole.MEMBER)
        const folder = await createFolderAs(creator, ws, "Left behind")

        await db.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: ws, userId: creator.id } } })
        signIn(creator, ws)
        expect(await folders.deleteFolder(folder.id)).toEqual({ error: "Permission denied" })
        expect(await db.folder.count({ where: { id: folder.id } })).toBe(1)
    })

    it("lets the workspace Owner delete any folder, but not workspace admins", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const member = await user("member")
        const admin = await user("admin")
        await addMember(ws, member, WorkspaceRole.MEMBER)
        await addMember(ws, admin, WorkspaceRole.ADMIN)

        const folder = await createFolderAs(member, ws, "Member's folder")
        signIn(admin, ws)
        expect(await folders.deleteFolder(folder.id)).toEqual({ error: "Permission denied" })
        signIn(owner, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: "Folder deleted successfully" })
    })

    it("makes folder-only videos private when their folder is deleted", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Scoped")
        const base = { filename: "c.mp4", workspaceId: ws, ownerId: owner.id, folderID: folder.id, isProcessing: false }
        const folderOnly = await db.video.create({ data: { ...base, title: "f", path: `/video${folder.path}/f.json/master.m3u8`, visibility: VideoVisibility.FOLDER } })
        const pub = await db.video.create({ data: { ...base, title: "p", path: `/video${folder.path}/p.json/master.m3u8`, visibility: VideoVisibility.PUBLIC } })

        signIn(owner, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: expect.stringContaining("now private") })
        expect(await db.video.findUniqueOrThrow({ where: { id: folderOnly.id } })).toMatchObject({ folderID: null, visibility: VideoVisibility.PRIVATE })
        expect(await db.video.findUniqueOrThrow({ where: { id: pub.id } })).toMatchObject({ folderID: null, visibility: VideoVisibility.PUBLIC })
        expect(state.revalidated).toEqual(expect.arrayContaining([ROUTES.video(folderOnly.publicId), ROUTES.video(pub.publicId)]))
        expect(state.revalidated).not.toContain(`/${folderOnly.id}`)
    })

    it("takes a deleted folder's videos out of it without moving files or changing playback paths", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Reels")
        const folderSlug = folder.path.replace(/^\//, "")
        const base = { filename: "clip.mp4", workspaceId: ws, ownerId: owner.id, folderID: folder.id, isProcessing: false }

        // One video in the current flat layout, one uploaded under the older folder layout.
        const flat = await db.video.create({ data: { ...base, title: "Flat", path: `/video/${ws}/vid-1.json/master.m3u8` } })
        const legacy = await db.video.create({ data: { ...base, title: "Legacy", path: `/video/${folderSlug}/vid-2.json/master.m3u8` } })

        const legacyVod = join(testDb.root, "data", "vod", folderSlug, "vid-2")
        await mkdir(legacyVod, { recursive: true })
        await writeFile(join(legacyVod, "segment.ts"), "segment")
        const legacyJson = join(testDb.root, "data", "json", folderSlug, "vid-2.json")
        await mkdir(join(testDb.root, "data", "json", folderSlug), { recursive: true })
        await writeFile(legacyJson, JSON.stringify({ path: `/${folderSlug}/vid-2` }))

        signIn(owner, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: expect.any(String) })

        expect(await db.video.findUniqueOrThrow({ where: { id: flat.id } })).toMatchObject({ folderID: null, path: flat.path })
        expect(await db.video.findUniqueOrThrow({ where: { id: legacy.id } })).toMatchObject({ folderID: null, path: legacy.path })
        expect(existsSync(join(legacyVod, "segment.ts"))).toBe(true)
        expect(await readFile(legacyJson, "utf8")).toBe(JSON.stringify({ path: `/${folderSlug}/vid-2` }))
    })
})

describe("folder privacy (WORKSPACE / PRIVATE / INVITATION)", () => {
    it("enforces WORKSPACE, PRIVATE, and INVITATION access and keeps canWatchVideo and visibleVideoWhere in agreement", async () => {
        const { FolderVisibility } = await import("@/lib/folder-visibility")
        const { canWatchVideo } = await import("@/lib/watch-access")
        const { visibleVideoWhere } = await import("@/lib/video-visibility")
        const { watchViewerFor } = await import("@/lib/workspace")

        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const creator = await user("creator")
        const invited = await user("invited")
        const teammate = await user("teammate")
        const outsider = await user("outsider")
        await addMember(ws, creator, WorkspaceRole.MEMBER)
        await addMember(ws, invited, WorkspaceRole.MEMBER)
        await addMember(ws, teammate, WorkspaceRole.MEMBER)

        signIn(creator, ws)
        const created = await folders.createFolder("PrivacyTest", FolderVisibility.INVITATION)
        if ("error" in created) throw new Error(created.error)
        const folderId = created.folder.id
        expect(await folders.addFolderMember(folderId, invited.id)).toEqual({ ok: true })
        // Can also invite by @username
        const byHandle = await user("byhandle")
        await db.user.update({ where: { id: byHandle.id }, data: { username: "cool_handle" } })
        await addMember(ws, byHandle, WorkspaceRole.MEMBER)
        expect(await folders.addFolderMember(folderId, "@cool_handle")).toEqual({ ok: true })
        expect(await folders.removeFolderMember(folderId, byHandle.id)).toEqual({ ok: true })

        const vid = await db.video.create({
            data: {
                title: "FolderClip",
                filename: "clip.mp4",
                path: `/video/${ws}/clip.json/master.m3u8`,
                ownerId: creator.id,
                workspaceId: ws,
                folderID: folderId,
                visibility: VideoVisibility.FOLDER,
                isProcessing: false,
            },
            include: { allowedUsers: { select: { userId: true } } },
        })

        const checkAgreement = async (person: { id: string }, expected: boolean) => {
            const viewer = await watchViewerFor({ id: person.id, role: Role.USER })
            expect(canWatchVideo(viewer, vid)).toBe(expected)
            const matched = await db.video.findMany({ where: { AND: [{ id: vid.id }, visibleVideoWhere(viewer)] }, select: { id: true } })
            expect(matched.length === 1).toBe(expected)
        }

        // INVITATION: creator + invited can watch; uninvited teammate, owner, and outsider cannot
        await checkAgreement(creator, true)
        await checkAgreement(invited, true)
        await checkAgreement(teammate, false)
        await checkAgreement(owner, false)
        await checkAgreement(outsider, false)

        // Non-creator cannot change privacy
        signIn(teammate, ws)
        expect(await folders.updateFolderVisibility(folderId, FolderVisibility.WORKSPACE)).toEqual({
            error: "Only the folder creator or a folder admin can change its privacy",
        })

        // WORKSPACE: all workspace members can access and watch; outsider still cannot; inviting is rejected
        signIn(creator, ws)
        expect(await folders.updateFolderVisibility(folderId, FolderVisibility.WORKSPACE)).toEqual({
            ok: true,
            visibility: FolderVisibility.WORKSPACE,
        })
        expect(await folders.addFolderMember(folderId, teammate.id)).toEqual({
            error: "Switch folder privacy to Invitation to invite workspace members",
        })
        await checkAgreement(creator, true)
        await checkAgreement(invited, true)
        await checkAgreement(teammate, true)
        await checkAgreement(owner, true)
        await checkAgreement(outsider, false)

        // PRIVATE: only creator can access and watch; invited & teammate cannot; inviting is rejected
        expect(await folders.updateFolderVisibility(folderId, FolderVisibility.PRIVATE)).toEqual({
            ok: true,
            visibility: FolderVisibility.PRIVATE,
        })
        expect(await folders.addFolderMember(folderId, teammate.id)).toEqual({
            error: "Switch folder privacy to Invitation to invite workspace members",
        })
        await checkAgreement(creator, true)
        await checkAgreement(invited, false)
        await checkAgreement(teammate, false)
        await checkAgreement(owner, false)
        await checkAgreement(outsider, false)
    })
})
