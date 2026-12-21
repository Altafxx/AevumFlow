import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    cookie: undefined as string | undefined,
    queueResumed: 0,
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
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
vi.mock("@/app/action/minio", () => ({ initializeMinio: async () => undefined }))
vi.mock("@/lib/video-queue", () => ({
    resumeVideoQueue: () => {
        state.queueResumed += 1
    },
}))

type Db = typeof import("@/lib/db-client")["db"]
type Person = { id: string; email: string; workspaceId: string }

let testDb: { root: string; cleanup: () => void }
let db: Db
let videos: typeof import("@/app/action/video")
let workspaces: typeof import("@/lib/workspace")
let api: typeof import("@/app/api/[...route]/route")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    videos = await import("@/app/action/video")
    workspaces = await import("@/lib/workspace")
    api = await import("@/app/api/[...route]/route")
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
    state.queueResumed = 0
})

async function person(id: string, role: "SUPER_ADMIN" | "ADMIN" | "USER" | "GUEST" = "USER"): Promise<Person> {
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

async function join_(workspaceId: string, who: Person, role: "ADMIN" | "MEMBER" | "VIEWER") {
    await db.workspaceMember.create({ data: { workspaceId, userId: who.id, role } })
}

async function folder(owner: Person, name: string, isPublic = true) {
    return db.folder.create({ data: { name, isPublic, path: `/${owner.workspaceId}/${name}`, ownerId: owner.id, workspaceId: owner.workspaceId } })
}

async function video(owner: Person, title: string, extra: { isPublic?: boolean; folderID?: number; allowedUsers?: string; workspaceId?: string } = {}) {
    return db.video.create({
        data: {
            title,
            filename: `${title}.mp4`,
            path: `/video/${owner.workspaceId}/${title}.json/master.m3u8`,
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            isProcessing: false,
            ...extra,
        },
    })
}

function titles(list: { title: string }[]) {
    return list.map((item) => item.title).sort()
}

function clip(name = "clip.mp4", type = "video/mp4", bytes = 16) {
    return new File([new Uint8Array(bytes)], name, { type })
}

function isError(value: unknown): value is Error {
    return value instanceof Error
}

describe("video listing", () => {
    it("shows anonymous visitors only public videos outside private folders", async () => {
        const owner = await person("owner")
        const hidden = await folder(owner, "hidden", false)
        const open = await folder(owner, "open", true)
        await video(owner, "public-root")
        await video(owner, "public-in-open", { folderID: open.id })
        await video(owner, "public-in-hidden", { folderID: hidden.id })
        await video(owner, "private", { isPublic: false })

        expect(titles(await videos.fetchVideos())).toEqual(["public-in-open", "public-root"])
        expect(titles(await videos.fetchPublicVideos())).toEqual(["public-in-open", "public-root"])
    })

    it("shows a member the current workspace, their own and shared videos, but not other private videos", async () => {
        const owner = await person("owner")
        const member = await person("member")
        const stranger = await person("stranger")
        await join_(owner.workspaceId, member, "VIEWER")
        await video(owner, "team-private", { isPublic: false })
        await video(stranger, "stranger-private", { isPublic: false })
        await video(stranger, "shared-with-member", { isPublic: false, allowedUsers: JSON.stringify([member.id]) })
        await video(member, "member-own", { isPublic: false })
        await video(stranger, "stranger-public")

        signIn(member, owner.workspaceId)
        expect(titles(await videos.fetchVideos())).toEqual(["member-own", "shared-with-member", "stranger-public", "team-private"])

        signIn(member)
        expect(titles(await videos.fetchUserVideos())).toEqual(["member-own", "shared-with-member", "stranger-public"])
    })

    it("returns home statuses only for videos the viewer can see", async () => {
        const owner = await person("owner")
        const pub = await video(owner, "pub")
        const priv = await video(owner, "priv", { isPublic: false })

        expect((await videos.fetchHomeVideoStatuses([pub.id, priv.id, -1, 1.5])).map((item) => item.id)).toEqual([pub.id])
        expect(await videos.fetchHomeVideoStatuses([])).toEqual([])

        signIn(owner)
        expect((await videos.fetchHomeVideoStatuses([pub.id, priv.id, pub.id])).map((item) => item.id).sort()).toEqual([pub.id, priv.id].sort())
    })
})

describe("watching a private video", () => {
    it("allows the owner, workspace members and the allowed list, but not staff or strangers", async () => {
        const owner = await person("owner")
        const member = await person("member")
        const allowed = await person("allowed")
        const stranger = await person("stranger")
        const superAdmin = await person("root", "SUPER_ADMIN")
        await join_(owner.workspaceId, member, "VIEWER")
        const v = await video(owner, "secret", { isPublic: false, allowedUsers: JSON.stringify([allowed.id]) })

        expect(await videos.fetchVideoByIDWithAuth(v.id)).toBeNull()
        for (const viewer of [owner, member, allowed]) {
            signIn(viewer)
            expect((await videos.fetchVideoByIDWithAuth(v.id))?.id).toBe(v.id)
        }
        for (const viewer of [stranger, superAdmin]) {
            signIn(viewer)
            expect(await videos.fetchVideoByIDWithAuth(v.id)).toBeNull()
        }
        expect(await videos.fetchVideoByIDWithAuth(9999)).toBeNull()
    })
})

describe("editing and deleting videos", () => {
    it("lets the owner edit details and permissions, and blocks others", async () => {
        const owner = await person("owner")
        const stranger = await person("stranger")
        const v = await video(owner, "mine")

        signIn(stranger)
        expect(await videos.updateVideoDetails(v.id, "Hijack")).toEqual(Error("Permission denied"))
        expect(await videos.updateVideoPermissions(v.id, false)).toEqual(Error("Permission denied"))
        state.session = null
        expect(await videos.updateVideoPermissions(v.id, false)).toEqual(Error("Authentication required"))

        signIn(owner)
        expect(await videos.updateVideoDetails(v.id, "x")).toEqual(Error("Title must be at least 2 characters"))
        expect(await videos.updateVideoDetails(v.id, " Better ", "  ")).toMatchObject({ video: { title: "Better", description: null } })
        expect(await videos.updateVideoPermissions(v.id, false, [stranger.id])).toMatchObject({ video: { isPublic: false, allowedUsers: JSON.stringify([stranger.id]) } })
        expect(await videos.updateVideoPermissions(v.id, true, [])).toMatchObject({ video: { isPublic: true, allowedUsers: null } })
    })

    it("lets members delete their own videos and workspace admins delete any, but not viewers", async () => {
        const owner = await person("owner")
        const admin = await person("wsadmin")
        const member = await person("member")
        const viewer = await person("viewer")
        await join_(owner.workspaceId, admin, "ADMIN")
        await join_(owner.workspaceId, member, "MEMBER")
        await join_(owner.workspaceId, viewer, "VIEWER")
        const ownersVideo = await video(owner, "owners")
        const membersVideo = await video({ ...member, workspaceId: owner.workspaceId }, "members")

        signIn(viewer, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual(Error("Permission denied"))
        signIn(member, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual(Error("Permission denied"))
        expect(await videos.deleteVideo(membersVideo.id)).toEqual({ message: "Video deleted" })
        signIn(admin, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual({ message: "Video deleted" })
        expect(await db.video.count()).toBe(0)
    })
})

describe("uploadVideo", () => {
    it("stores an upload under <workspace>/<video> and queues it", async () => {
        const owner = await person("owner")
        signIn(owner)
        const result = await videos.uploadVideo("My clip", clip(), "About it")
        if (isError(result)) throw result

        const match = result.video.path.match(new RegExp(`^/video/${owner.workspaceId}/([0-9a-f-]{36})\\.json/master\\.m3u8$`))
        expect(match).not.toBeNull()
        const id = match![1]
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId, id, "upload.mp4"))).toBe(true)
        expect(JSON.parse(readFileSync(join(testDb.root, "data/json", owner.workspaceId, `${id}.json`), "utf8"))).toEqual({ sequences: [{ clips: [] }] })
        expect(result.video).toMatchObject({ title: "My clip", description: "About it", ownerId: owner.id, workspaceId: owner.workspaceId, isProcessing: true })
        expect(state.queueResumed).toBe(1)
    })

    it("stores an upload in a folder under <workspace>/<folder>/<video>", async () => {
        const owner = await person("owner")
        const f = await folder(owner, "folder-uuid")
        signIn(owner)
        const result = await videos.uploadVideo("In folder", clip(), undefined, String(f.id), false, ["someone"])
        if (isError(result)) throw result
        expect(result.video.path).toMatch(new RegExp(`^/video/${owner.workspaceId}/folder-uuid/[0-9a-f-]{36}\\.json/master\\.m3u8$`))
        expect(result.video).toMatchObject({ folderID: f.id, isPublic: false, allowedUsers: JSON.stringify(["someone"]) })
    })

    it("rejects invalid files, folders from another workspace, and viewers", async () => {
        const owner = await person("owner")
        const other = await person("other")
        const viewer = await person("viewer")
        await join_(owner.workspaceId, viewer, "VIEWER")
        const foreign = await folder(other, "foreign")

        signIn(owner)
        expect(await videos.uploadVideo("x", clip())).toEqual(Error("Title must be 2 to 50 characters"))
        expect(await videos.uploadVideo("Picture", clip("a.png", "image/png"))).toEqual(Error("Please upload a valid video file."))
        expect(await videos.uploadVideo("Wrong folder", clip(), undefined, String(foreign.id))).toEqual(Error("That folder is not in this workspace"))

        signIn(viewer, owner.workspaceId)
        expect(await videos.uploadVideo("Viewer clip", clip())).toEqual(Error("You do not have permission to upload videos in this workspace"))

        const guest = await person("guest", "GUEST")
        signIn(guest)
        expect(await videos.uploadVideo("Guest clip", clip())).toEqual(Error("You do not have permission to upload videos in this workspace"))
        expect(await db.video.count()).toBe(0)
        expect(state.queueResumed).toBe(0)
    })
})

describe("public API", () => {
    async function get(path: string) {
        return api.GET(new Request(`http://localhost${path}`) as never)
    }

    it("lists public videos and hides private ones by id", async () => {
        const owner = await person("owner")
        const pub = await video(owner, "pub")
        const priv = await video(owner, "priv", { isPublic: false })

        const list = await get("/api/videos")
        expect(list.status).toBe(200)
        expect(((await list.json()) as { title: string }[]).map((item) => item.title)).toEqual(["pub"])

        expect((await get(`/api/videos/${pub.id}`)).status).toBe(200)
        expect((await get(`/api/videos/${priv.id}`)).status).toBe(404)
        expect((await get("/api/videos/abc")).status).toBe(404)
        expect((await get("/api/videos/0")).status).toBe(404)
    })
})
