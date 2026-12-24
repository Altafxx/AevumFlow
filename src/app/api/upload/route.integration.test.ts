import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { VideoVisibility } from "@/lib/video-visibility"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    cookie: undefined as string | undefined,
    queued: 0,
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("next/headers", () => ({
    cookies: async () => ({
        get: (name: string) => (state.cookie ? { name, value: state.cookie } : undefined),
        set: () => undefined,
        delete: () => undefined,
    }),
}))
vi.mock("@/lib/thumbnail-storage", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/thumbnail-storage")>()),
    initializeMinio: async () => undefined,
}))
vi.mock("@/lib/video-queue", () => ({
    enqueueVideoJobs: async () => {
        state.queued += 1
    },
}))

type Db = typeof import("@/lib/db-client")["db"]
type Person = { id: string; email: string; workspaceId: string }

let testDb: { root: string; cleanup: () => void }
let db: Db
let route: typeof import("@/app/api/upload/route")
let workspaces: typeof import("@/lib/workspace")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    route = await import("@/app/api/upload/route")
    workspaces = await import("@/lib/workspace")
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
    state.queued = 0
})

async function person(id: string, role: Role = Role.USER): Promise<Person> {
    const email = `${id}@example.test`
    await db.user.create({ data: { id, email, name: id, role } })
    const workspaceId = await workspaces.createPersonalWorkspace(id)
    if (!workspaceId) throw new Error("workspace was not created")
    return { id, email, workspaceId }
}

function signIn(who: Person, workspaceId = who.workspaceId) {
    state.session = { user: { id: who.id, email: who.email } }
    state.cookie = workspaceId
}

function uploadForm(fields: Record<string, string> = {}) {
    const form = new FormData()
    form.set("title", "My clip")
    form.set("video", new File([new Uint8Array(16)], "clip.mp4", { type: "video/mp4" }))
    form.set("visibility", VideoVisibility.WORKSPACE)
    for (const [name, value] of Object.entries(fields)) form.set(name, value)
    return form
}

async function post(form: FormData, headers: Record<string, string> = {}) {
    const encoded = new Response(form)
    const body = await encoded.arrayBuffer()
    return route.POST(new Request("http://localhost/api/upload", {
        method: "POST",
        body,
        headers: { "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength), ...headers },
    }))
}

/** A request whose body records whether anything tried to read it. */
function untouchedBodyRequest(headers: Record<string, string>) {
    const read = { started: false }
    const body = new ReadableStream({
        pull(controller) {
            read.started = true
            controller.close()
        },
    }, { highWaterMark: 0 })
    const request = new Request("http://localhost/api/upload", { method: "POST", body, headers, duplex: "half" } as RequestInit)
    return { request, read }
}

describe("POST /api/upload", () => {
    it("stores the upload for a member and queues it", async () => {
        const owner = await person("owner")
        signIn(owner)
        const response = await post(uploadForm({ description: "About #demo" }))
        expect(response.status).toBe(200)
        const reply = await response.json() as { message: string; publicId: string }
        expect(reply.message).toBe("Video uploaded")

        const stored = await db.video.findUniqueOrThrow({ where: { publicId: reply.publicId } })
        expect(stored).toMatchObject({ title: "My clip", description: "About #demo", ownerId: owner.id, workspaceId: owner.workspaceId, visibility: VideoVisibility.WORKSPACE })
        const id = stored.path.match(/\/([0-9a-f-]{36})\.json\//)![1]
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId, id, "upload.mp4"))).toBe(true)
        expect(state.queued).toBe(1)
    })

    it("refuses guests, viewers, and other sites before reading the body", async () => {
        const owner = await person("owner")
        const viewer = await person("viewer")
        await db.workspaceMember.create({ data: { workspaceId: owner.workspaceId, userId: viewer.id, role: WorkspaceRole.VIEWER } })
        const denied = { error: "You do not have permission to upload videos in this workspace" }

        const anonymous = untouchedBodyRequest({ "content-length": "16" })
        const anonymousReply = await route.POST(anonymous.request)
        expect(anonymousReply.status).toBe(403)
        expect(await anonymousReply.json()).toEqual(denied)
        expect(anonymous.read.started).toBe(false)

        signIn(viewer, owner.workspaceId)
        const asViewer = untouchedBodyRequest({ "content-length": "16" })
        expect((await route.POST(asViewer.request)).status).toBe(403)
        expect(asViewer.read.started).toBe(false)

        signIn(owner)
        const crossSite = untouchedBodyRequest({ "content-length": "16", origin: "https://evil.example", host: "localhost" })
        expect((await route.POST(crossSite.request)).status).toBe(403)
        expect(crossSite.read.started).toBe(false)
        expect(await db.video.count()).toBe(0)
    })

    it("checks the declared size against the admin max before reading the body", async () => {
        const owner = await person("owner")
        signIn(owner)

        const tooLarge = untouchedBodyRequest({ "content-length": String(101 * 1024 * 1024 + 1) })
        const reply = await route.POST(tooLarge.request)
        expect(reply.status).toBe(413)
        expect(await reply.json()).toEqual({ error: "Video size must be less than 100MB." })
        expect(tooLarge.read.started).toBe(false)

        const unsized = untouchedBodyRequest({})
        expect((await route.POST(unsized.request)).status).toBe(411)
        expect(unsized.read.started).toBe(false)

        await db.siteSettings.update({ where: { id: 1 }, data: { maxUploadSizeMb: 500 } })
        const allowed = untouchedBodyRequest({ "content-length": String(200 * 1024 * 1024) })
        expect((await route.POST(allowed.request)).status).toBe(400)
        expect(allowed.read.started).toBe(true)
    })

    it("returns the same validation messages as the upload action", async () => {
        const owner = await person("owner")
        signIn(owner)
        const reply = await post(uploadForm({ title: "x" }))
        expect(reply.status).toBe(400)
        expect(await reply.json()).toEqual({ error: "Title must be 2 to 50 characters" })
        expect(await (await post(uploadForm({ visibility: VideoVisibility.FOLDER }))).json()).toEqual({
            error: "Folder visibility needs the video to be in a folder",
        })
        expect(await (await post(uploadForm(), { origin: "http://localhost:3000" })).json()).toMatchObject({
            message: "Video uploaded",
        })
    })
})
