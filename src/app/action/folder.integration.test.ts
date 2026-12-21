import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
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
type TestUser = { id: string; email: string }
type Member = "ADMIN" | "MEMBER" | "VIEWER"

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
})

async function user(id: string, options: { role?: "USER" | "GUEST" } = {}): Promise<TestUser> {
    const email = `${id}@example.test`
    await db.user.create({ data: { id, email, name: id, role: options.role ?? "USER" } })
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
    it("stores folders under the workspace and folder UUIDs", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Projects")

        expect(folder.path).toMatch(new RegExp(`^/${ws}/[0-9a-f-]{36}$`))
        expect(existsSync(join(testDb.root, "data", "vod", folder.path.replace(/^\//, "")))).toBe(true)
        expect(existsSync(join(testDb.root, "data", "json", folder.path.replace(/^\//, "")))).toBe(true)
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
        await addMember(ws, viewer, "VIEWER")

        signIn(viewer, ws)
        expect(await folders.createFolder("Nope")).toEqual({
            error: "You do not have permission to create folders in this workspace",
        })
    })

    it("does not let a guest platform role create folders, even in their own workspace", async () => {
        const guest = await user("guest", { role: "GUEST" })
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
})

describe("deleting and editing folders", () => {
    it("lets members delete only folders they created", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const first = await user("first")
        const second = await user("second")
        await addMember(ws, first, "MEMBER")
        await addMember(ws, second, "MEMBER")

        const folder = await createFolderAs(first, ws, "First's folder")
        signIn(second, ws)
        expect(await folders.deleteFolder(folder.id)).toEqual({ error: "Permission denied" })

        signIn(first, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: "Folder deleted successfully" })
    })

    it("lets admins delete any folder in their workspace", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const member = await user("member")
        const admin = await user("admin")
        await addMember(ws, member, "MEMBER")
        await addMember(ws, admin, "ADMIN")

        const folder = await createFolderAs(member, ws, "Member's folder")
        signIn(admin, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: "Folder deleted successfully" })
    })

    it("moves a deleted folder's videos to the workspace root, rewriting their paths and files", async () => {
        const owner = await user("owner")
        const ws = await personalWorkspace(owner)
        const folder = await createFolderAs(owner, ws, "Reels")
        const folderSlug = folder.path.replace(/^\//, "")

        const video = await db.video.create({
            data: {
                title: "Clip",
                filename: "clip.mp4",
                path: `/video/${folderSlug}/vid-1.json/master.m3u8`,
                workspaceId: ws,
                ownerId: owner.id,
                folderID: folder.id,
                isProcessing: false,
            },
        })

        const vodDir = join(testDb.root, "data", "vod", folderSlug, "vid-1")
        await mkdir(vodDir, { recursive: true })
        await writeFile(join(vodDir, "segment.ts"), "segment")
        const jsonDir = join(testDb.root, "data", "json", folderSlug)
        await mkdir(jsonDir, { recursive: true })
        await writeFile(join(jsonDir, "vid-1.json"), JSON.stringify({ path: `/${folderSlug}/vid-1` }))

        signIn(owner, ws)
        expect(await folders.deleteFolder(folder.id)).toMatchObject({ message: expect.any(String) })

        const moved = await db.video.findUniqueOrThrow({ where: { id: video.id } })
        expect(moved.folderID).toBeNull()
        expect(moved.path).toBe(`/video/${ws}/vid-1.json/master.m3u8`)

        expect(existsSync(join(testDb.root, "data", "vod", ws, "vid-1", "segment.ts"))).toBe(true)
        expect(existsSync(join(testDb.root, "data", "vod", folderSlug))).toBe(false)
        const manifest = await readFile(join(testDb.root, "data", "json", ws, "vid-1.json"), "utf8")
        expect(manifest).toBe(JSON.stringify({ path: `/${ws}/vid-1` }))
    })
})
