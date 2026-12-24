import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { Role } from "@/lib/permission-map"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string; name: string } },
    cookie: undefined as string | undefined,
    queued: [] as number[],
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers(),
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
vi.mock("@/lib/thumbnail-storage", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/thumbnail-storage")>()),
    initializeMinio: async () => undefined,
}))
vi.mock("@/lib/video-queue", () => ({
    enqueueVideoJobs: async (videoId: number) => {
        state.queued.push(videoId)
    },
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let POST: typeof import("./route").POST
let createPersonalWorkspace: typeof import("@/lib/workspace").createPersonalWorkspace

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    ;({ db } = await import("@/lib/db-client"))
    ;({ POST } = await import("./route"))
    ;({ createPersonalWorkspace } = await import("@/lib/workspace"))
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
    state.queued = []
})

/** Builds the POST a browser sends for the upload form, including its multipart Content-Type and Content-Length. */
async function uploadRequest(form: FormData) {
    const serialized = new Response(form)
    const body = Buffer.from(await serialized.arrayBuffer())
    return new Request("http://localhost/api/upload", {
        method: "POST",
        headers: { "content-type": serialized.headers.get("content-type") ?? "", "content-length": String(body.length) },
        body,
    })
}

async function signedInUploader() {
    const user = await db.user.create({ data: { id: "uploader", email: "uploader@example.test", name: "Uploader", role: Role.USER } })
    const workspaceId = await createPersonalWorkspace(user.id)
    if (!workspaceId) throw new Error("personal workspace was not created")
    state.session = { user: { id: user.id, email: user.email ?? "", name: user.name ?? "" } }
    state.cookie = workspaceId
    return { workspaceId }
}

function incomingFiles() {
    const dir = join(testDb.root, "data", "vod", ".incoming")
    return existsSync(dir) ? readdirSync(dir) : []
}

describe("POST /api/upload", () => {
    it("streams a video into the uploader's workspace with its details, then queues processing", async () => {
        const { workspaceId } = await signedInUploader()
        const form = new FormData()
        form.append("title", "Streamed upload")
        form.append("description", "Body text")
        form.append("tags", "launch")
        form.append("video", new File([Buffer.from("streamed-video")], "streamed.mp4", { type: "video/mp4" }))

        const response = await POST(await uploadRequest(form))
        expect(response.status).toBe(200)
        const { publicId } = (await response.json()) as { publicId: string }

        const video = await db.video.findUniqueOrThrow({ where: { publicId } })
        expect(video).toMatchObject({ title: "Streamed upload", filename: "streamed.mp4", workspaceId })
        // Path is /video/<workspace-uuid>/<video-uuid>.json/master.m3u8
        const fileName = video.path.split("/")[3].replace(".json", "")
        const storedDir = join(testDb.root, "data", "vod", workspaceId, fileName)
        expect(readFileSync(join(storedDir, "upload.mp4"), "utf8")).toBe("streamed-video")
        expect(state.queued).toEqual([video.id])
        expect(incomingFiles()).toEqual([])
    })

    it("refuses a non-video file and leaves no temporary upload behind", async () => {
        await signedInUploader()
        const form = new FormData()
        form.append("title", "Not a video")
        form.append("video", new File([Buffer.from("plain")], "notes.txt", { type: "text/plain" }))

        const response = await POST(await uploadRequest(form))
        expect(response.status).toBe(400)
        expect(await db.video.count()).toBe(0)
        expect(state.queued).toEqual([])
        expect(incomingFiles()).toEqual([])
    })

    it("refuses signed-out requests before reading the body", async () => {
        const form = new FormData()
        form.append("title", "Anonymous")
        form.append("video", new File([Buffer.from("video")], "anon.mp4", { type: "video/mp4" }))
        const response = await POST(await uploadRequest(form))
        expect(response.status).toBe(403)
        expect(incomingFiles()).toEqual([])
    })
})
