import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { ROUTES } from "@/lib/routes"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { VideoVisibility } from "@/lib/video-visibility"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    cookie: undefined as string | undefined,
    queueResumed: 0,
    revalidated: [] as string[],
    removedThumbnails: [] as string[],
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({
    revalidatePath: (path: string) => {
        state.revalidated.push(path)
    },
}))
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
vi.mock("@/lib/thumbnail-storage", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/thumbnail-storage")>()
    const { Readable } = await import("node:stream")
    return {
        ...actual,
        initializeMinio: async () => undefined,
        removeThumbnail: async (thumbnail: string | null) => {
            if (thumbnail) state.removedThumbnails.push(thumbnail)
        },
        readThumbnail: async (thumbnail: string | null) =>
            actual.thumbnailObjectName(thumbnail) ? Readable.from([Buffer.from("webp-bytes")]) : null,
    }
})
vi.mock("@/lib/video-queue", () => ({
    enqueueVideoJobs: async () => {
        state.queueResumed += 1
    },
}))

type Db = typeof import("@/lib/db-client")["db"]
type Person = { id: string; email: string; workspaceId: string }

let testDb: { root: string; cleanup: () => void }
let db: Db
let videos: typeof import("@/app/action/video-reads") &
    typeof import("@/app/action/video-edit") &
    typeof import("@/app/action/video-trash") &
    typeof import("@/app/action/video-upload")
let videoQueries: typeof import("@/lib/video-queries")
let workspaces: typeof import("@/lib/workspace")
let api: typeof import("@/app/api/[...route]/route")
let previews: typeof import("@/app/previews/[id]/route")

beforeAll(async () => {
    process.env.NEXTAUTH_SECRET ||= "test-secret"
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    videos = {
        ...(await import("@/app/action/video-reads")),
        ...(await import("@/app/action/video-edit")),
        ...(await import("@/app/action/video-trash")),
        ...(await import("@/app/action/video-upload")),
    }
    videoQueries = await import("@/lib/video-queries")
    workspaces = await import("@/lib/workspace")
    api = await import("@/app/api/[...route]/route")
    previews = await import("@/app/previews/[id]/route")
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
    state.revalidated = []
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

async function join_(workspaceId: string, who: Person, role: Exclude<WorkspaceRole, typeof WorkspaceRole.OWNER>) {
    await db.workspaceMember.create({ data: { workspaceId, userId: who.id, role } })
}

async function folder(owner: Person, name: string, members: Person[] = [owner]) {
    return db.folder.create({
        data: {
            name,
            path: `/${owner.workspaceId}/${name}`,
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            members: { create: members.map((member) => ({ userId: member.id })) },
        },
    })
}

async function video(
    owner: Person,
    title: string,
    extra: { visibility?: VideoVisibility; folderID?: number; allowedUsers?: string[]; workspaceId?: string } = {},
) {
    const { allowedUsers = [], ...rest } = extra
    return db.video.create({
        data: {
            title,
            filename: `${title}.mp4`,
            path: `/video/${owner.workspaceId}/${title}.json/master.m3u8`,
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            isProcessing: false,
            ...rest,
            allowedUsers: { create: allowedUsers.map((userId) => ({ userId })) },
        },
    })
}

function titles(list: { title: string }[]) {
    return list.map((item) => item.title).sort()
}

function clip(name = "clip.mp4", type = "video/mp4", bytes = 16) {
    return new File([new Uint8Array(bytes)], name, { type })
}

function failed(error: string) {
    return { error }
}

describe("explore", () => {
    it("lists public videos from every workspace, including ones in folders, and nothing else", async () => {
        const owner = await person("owner")
        const other = await person("other")
        const closed = await folder(owner, "closed")
        await video(owner, "public-root", { visibility: VideoVisibility.PUBLIC })
        await video(owner, "public-in-folder", { visibility: VideoVisibility.PUBLIC, folderID: closed.id })
        await video(other, "other-public", { visibility: VideoVisibility.PUBLIC })
        await video(owner, "workspace", { visibility: VideoVisibility.WORKSPACE })
        await video(owner, "folder", { visibility: VideoVisibility.FOLDER, folderID: closed.id })
        await video(owner, "private", { visibility: VideoVisibility.PRIVATE })

        const anonymous = (await videos.fetchExploreVideos()).items
        expect(titles(anonymous)).toEqual(["other-public", "public-in-folder", "public-root"])
        expect(anonymous.find((item) => item.title === "other-public")?.workspace.id).toBe(other.workspaceId)

        signIn(owner)
        expect(titles((await videos.fetchExploreVideos()).items)).toEqual(["other-public", "public-in-folder", "public-root"])
    })
})

describe("search", () => {
    /** Adds a description, tags, and an upload time to a test video. */
    async function describeVideo(id: number, extra: { description?: string; tags?: string[]; createdAt?: Date }) {
        await db.video.update({
            where: { id },
            data: {
                description: extra.description,
                createdAt: extra.createdAt,
                tags: extra.tags
                    ? { create: extra.tags.map((name) => ({ tag: { connectOrCreate: { where: { name }, create: { name } } } })) }
                    : undefined,
            },
        })
    }

    const query = (params: Record<string, string>) => new URLSearchParams(params).toString()

    it("matches every word in the title or description, case-insensitively, and never treats % or _ as wildcards", async () => {
        const owner = await person("owner")
        const sunset = await video(owner, "Sunset Beach", { visibility: VideoVisibility.PUBLIC })
        const city = await video(owner, "City lights", { visibility: VideoVisibility.PUBLIC })
        await video(owner, "Discount 500", { visibility: VideoVisibility.PUBLIC })
        await describeVideo(city.id, { description: "A beach town at night" })
        await describeVideo(sunset.id, { description: "Golden hour, 50% off" })

        expect(titles((await videos.fetchExploreVideos(query({ q: "beach" }))).items)).toEqual(["City lights", "Sunset Beach"])
        expect(titles((await videos.fetchExploreVideos(query({ q: "BEACH night" }))).items)).toEqual(["City lights"])
        // "%" and "_" split words: "50%" searches "50" (both), and "golden_hour" needs both words (not "Discount 500").
        expect(titles((await videos.fetchExploreVideos(query({ q: "50%" }))).items)).toEqual(["Discount 500", "Sunset Beach"])
        expect(titles((await videos.fetchExploreVideos(query({ q: "golden_hour" }))).items)).toEqual(["Sunset Beach"])
        expect(titles((await videos.fetchExploreVideos(query({ q: "5_0" }))).items)).toEqual(["Discount 500", "Sunset Beach"])
        expect(titles((await videos.fetchExploreVideos(query({ q: "% _" }))).items)).toEqual(["City lights", "Discount 500", "Sunset Beach"])
    })

    it("requires every tag, from #words in the text or ?tag=, and keeps the plain ?tag= link working", async () => {
        const owner = await person("owner")
        const both = await video(owner, "both", { visibility: VideoVisibility.PUBLIC })
        const travel = await video(owner, "travel-only", { visibility: VideoVisibility.PUBLIC })
        await describeVideo(both.id, { tags: ["travel", "food"] })
        await describeVideo(travel.id, { tags: ["travel"] })

        expect(titles((await videos.fetchExploreVideos(query({ tag: "travel" }))).items)).toEqual(["both", "travel-only"])
        expect(titles((await videos.fetchExploreVideos(query({ q: "#travel #food" }))).items)).toEqual(["both"])
        expect(titles((await videos.fetchExploreVideos("tag=travel&tag=food")).items)).toEqual(["both"])
        expect(titles((await videos.fetchExploreVideos(query({ tag: "missing" }))).items)).toEqual([])
    })

    it("filters by upload day in the searcher's time zone, inclusive of both ends", async () => {
        const owner = await person("owner")
        // 2026-12-24 23:30 in UTC+8 is 15:30 UTC; 2026-12-25 00:30 in UTC+8 is 16:30 UTC on the 24th.
        const late24 = await video(owner, "late-24", { visibility: VideoVisibility.PUBLIC })
        const early25 = await video(owner, "early-25", { visibility: VideoVisibility.PUBLIC })
        const day26 = await video(owner, "day-26", { visibility: VideoVisibility.PUBLIC })
        await describeVideo(late24.id, { createdAt: new Date("2026-12-24T15:30:00Z") })
        await describeVideo(early25.id, { createdAt: new Date("2026-12-24T16:30:00Z") })
        await describeVideo(day26.id, { createdAt: new Date("2026-12-26T04:00:00Z") })

        const utc8 = { tz: "-480" }
        expect(titles((await videos.fetchExploreVideos(query({ from: "2026-12-25", to: "2026-12-25", ...utc8 }))).items)).toEqual(["early-25"])
        expect(titles((await videos.fetchExploreVideos(query({ from: "2026-12-25", ...utc8 }))).items)).toEqual(["day-26", "early-25"])
        expect(titles((await videos.fetchExploreVideos(query({ to: "2026-12-24", ...utc8 }))).items)).toEqual(["late-24"])
        // In UTC both of the first two fall on the 24th.
        expect(titles((await videos.fetchExploreVideos(query({ from: "2026-12-24", to: "2026-12-24" }))).items)).toEqual(["early-25", "late-24"])
    })

    it("never widens visibility: Explore stays Public-only and Home searches only what the viewer can watch", async () => {
        const owner = await person("owner")
        const member = await person("member")
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        const shared = await folder(owner, "shared", [owner, member])
        const secret = await folder(owner, "secret", [owner])
        await video(owner, "match public", { visibility: VideoVisibility.PUBLIC })
        await video(owner, "match workspace", { visibility: VideoVisibility.WORKSPACE })
        await video(owner, "match shared folder", { visibility: VideoVisibility.FOLDER, folderID: shared.id })
        await video(owner, "match secret folder", { visibility: VideoVisibility.FOLDER, folderID: secret.id })
        await video(owner, "match private", { visibility: VideoVisibility.PRIVATE })
        const trashed = await video(owner, "match trashed", { visibility: VideoVisibility.PUBLIC })
        await db.video.update({ where: { id: trashed.id }, data: { trashedAt: new Date() } })

        expect(titles((await videos.fetchExploreVideos(query({ q: "match" }))).items)).toEqual(["match public"])

        signIn(member, owner.workspaceId)
        const results = await videos.searchWorkspaceVideos(query({ q: "match" }))
        expect(titles(results!.items)).toEqual(["match public", "match shared folder", "match workspace"])
        expect(results!.total).toBe(3)
        expect(results!.workspace.id).toBe(owner.workspaceId)

        state.session = null
        expect(await videos.searchWorkspaceVideos(query({ q: "match" }))).toBeNull()
    })

    it("ignores a search query that is not a string", async () => {
        const owner = await person("owner")
        await video(owner, "public", { visibility: VideoVisibility.PUBLIC })
        const crafted = { tags: [{ not: "" }] } as unknown as string
        expect(titles((await videos.fetchExploreVideos(crafted)).items)).toEqual(["public"])
    })
})

describe("paged lists", () => {
    it("pages explore, home loose videos, and folder pages, with folder previews and counts", async () => {
        const owner = await person("owner")
        const member = await person("member")
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        const big = await folder(owner, "big", [owner, member])
        for (let index = 0; index < 13; index++) {
            await video(owner, `big-${String(index).padStart(2, "0")}`, { visibility: VideoVisibility.FOLDER, folderID: big.id })
        }
        const elsewhere = await person("elsewhere")
        for (let index = 0; index < 25; index++) {
            await video(owner, `loose-${String(index).padStart(2, "0")}`, { visibility: VideoVisibility.WORKSPACE })
            await video(elsewhere, `public-${String(index).padStart(2, "0")}`, { visibility: VideoVisibility.PUBLIC })
        }

        const explorePage1 = await videos.fetchExploreVideos(undefined, 1)
        expect(explorePage1.items).toHaveLength(24)
        expect(explorePage1.hasNext).toBe(true)
        const explorePage2 = await videos.fetchExploreVideos(undefined, 2)
        expect(explorePage2.items).toHaveLength(1)
        expect(explorePage2.hasNext).toBe(false)

        signIn(member, owner.workspaceId)
        const home = await videos.fetchWorkspaceHome()
        expect(home!.looseTotal).toBe(25)
        expect(home!.videos).toHaveLength(24)
        expect(home!.hasNext).toBe(true)
        expect(home!.folders).toEqual([expect.objectContaining({ name: "big", locked: false, videoCount: 13 })])
        expect(home!.folders[0]!.videos).toHaveLength(12)

        const homePage2 = await videos.fetchWorkspaceHome(2)
        expect(homePage2!.videos).toHaveLength(1)
        expect(homePage2!.hasNext).toBe(false)

        const folderPage = await videos.fetchFolderPage(big.publicId)
        expect(folderPage!.videos).toHaveLength(13)
        expect(folderPage!.hasNext).toBe(false)
    })
})

describe("workspace home", () => {
    it("needs a signed-in user", async () => {
        expect(await videos.fetchWorkspaceHome()).toBeNull()
    })

    it("groups watchable videos by open folders and hides other folders from members", async () => {
        const owner = await person("owner")
        const member = await person("member")
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        const shared = await folder(owner, "shared", [owner, member])
        const secret = await folder(owner, "secret", [owner])
        await video(owner, "root-workspace", { visibility: VideoVisibility.WORKSPACE })
        await video(owner, "root-private", { visibility: VideoVisibility.PRIVATE })
        await video(owner, "shared-folder", { visibility: VideoVisibility.FOLDER, folderID: shared.id })
        await video(owner, "secret-folder", { visibility: VideoVisibility.FOLDER, folderID: secret.id })
        await video(owner, "secret-workspace", { visibility: VideoVisibility.WORKSPACE, folderID: secret.id })
        await video(member, "elsewhere", { visibility: VideoVisibility.WORKSPACE })

        signIn(member, owner.workspaceId)
        const home = await videos.fetchWorkspaceHome()
        expect(home?.workspace.id).toBe(owner.workspaceId)
        // A workspace-wide video in a folder the member cannot open shows without its folder.
        expect(titles(home!.videos)).toEqual(["root-workspace", "secret-workspace"])
        expect(home!.folders.map((item) => ({ name: item.name, locked: item.locked, videos: titles(item.videos) }))).toEqual([
            { name: "shared", locked: false, videos: ["shared-folder"] },
        ])
    })

    it("shows the workspace Owner folders they are not in as locked, with no videos", async () => {
        const owner = await person("owner")
        const admin = await person("admin")
        await join_(owner.workspaceId, admin, WorkspaceRole.ADMIN)
        const adminsFolder = await folder({ ...admin, workspaceId: owner.workspaceId }, "admins", [admin])
        await video({ ...admin, workspaceId: owner.workspaceId }, "admins-folder-video", { visibility: VideoVisibility.FOLDER, folderID: adminsFolder.id })

        signIn(owner)
        const home = await videos.fetchWorkspaceHome()
        expect(home!.folders).toEqual([{ id: adminsFolder.id, publicId: adminsFolder.publicId, name: "admins", locked: true, videoCount: 0, videos: [] }])
        expect(home!.videos).toEqual([])
        expect(await videos.fetchFolderPage(adminsFolder.publicId)).toBeNull()

        signIn(admin, owner.workspaceId)
        expect((await videos.fetchWorkspaceHome())!.folders).toEqual([
            expect.objectContaining({ name: "admins", locked: false }),
        ])
        expect(await videos.fetchFolderPage(adminsFolder.publicId)).toMatchObject({
            folder: { id: adminsFolder.id, publicId: adminsFolder.publicId, name: "admins" },
            videos: [expect.objectContaining({ title: "admins-folder-video" })],
        })
    })

    it("returns home statuses only for videos the viewer can see", async () => {
        const owner = await person("owner")
        const pub = await video(owner, "pub", { visibility: VideoVisibility.PUBLIC })
        const priv = await video(owner, "priv", { visibility: VideoVisibility.PRIVATE })

        expect((await videos.fetchHomeVideoStatuses([pub.id, priv.id, -1, 1.5])).map((item) => item.id)).toEqual([pub.id])
        expect(await videos.fetchHomeVideoStatuses([])).toEqual([])

        signIn(owner)
        expect((await videos.fetchHomeVideoStatuses([pub.id, priv.id, pub.id])).map((item) => item.id).sort()).toEqual([pub.id, priv.id].sort())
    })
})

describe("watching by scope", () => {
    it("applies each scope, with the allowed list on top and no staff bypass", async () => {
        const owner = await person("owner")
        const wsMember = await person("member")
        const folderMember = await person("fmember")
        const allowed = await person("allowed")
        const stranger = await person("stranger")
        const superAdmin = await person("root", Role.SUPER_ADMIN)
        await join_(owner.workspaceId, wsMember, WorkspaceRole.VIEWER)
        await join_(owner.workspaceId, folderMember, WorkspaceRole.VIEWER)
        const f = await folder(owner, "f", [owner, folderMember])
        const list = [allowed.id]
        const workspaceVideo = await video(owner, "ws", { visibility: VideoVisibility.WORKSPACE, allowedUsers: list })
        const folderVideo = await video(owner, "fo", { visibility: VideoVisibility.FOLDER, folderID: f.id, allowedUsers: list })
        const privateVideo = await video(owner, "pr", { visibility: VideoVisibility.PRIVATE, folderID: f.id, allowedUsers: list })

        const expected: [Person, number[]][] = [
            [owner, [workspaceVideo.id, folderVideo.id, privateVideo.id]],
            [wsMember, [workspaceVideo.id]],
            [folderMember, [workspaceVideo.id, folderVideo.id]],
            [allowed, [workspaceVideo.id, folderVideo.id, privateVideo.id]],
            [stranger, []],
            [superAdmin, []],
        ]
        for (const [viewer, ids] of expected) {
            signIn(viewer)
            const seen = []
            for (const target of [workspaceVideo, folderVideo, privateVideo]) {
                if ((await videoQueries.fetchVideoByIDWithAuth(target.publicId))?.id === target.id) seen.push(target.id)
            }
            expect(seen, viewer.id).toEqual(ids)
        }
        state.session = null
        expect(await videoQueries.fetchVideoByIDWithAuth(workspaceVideo.publicId)).toBeNull()
        expect(await videoQueries.fetchVideoByIDWithAuth("00000000-0000-0000-0000-000000000000")).toBeNull()
    })
})

describe("editing and deleting videos", () => {
    it("lets the owner edit details and scope, and blocks others", async () => {
        const owner = await person("owner")
        const stranger = await person("stranger")
        const v = await video(owner, "mine")
        const f = await folder(owner, "f")
        const inFolder = await video(owner, "in-folder", { folderID: f.id })

        signIn(stranger)
        expect(await videos.updateVideoDetails(v.id, "Hijack")).toEqual(failed("Permission denied"))
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PRIVATE)).toEqual(failed("Permission denied"))
        state.session = null
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PRIVATE)).toEqual(failed("Authentication required"))

        signIn(owner)
        expect(await videos.updateVideoDetails(v.id, "x")).toEqual(failed("Title must be at least 2 characters"))
        expect(await videos.updateVideoDetails(v.id, " Better ", "  ")).toMatchObject({ video: { title: "Better", description: null } })
        expect(state.revalidated).toContain(ROUTES.video(v.publicId))
        expect(state.revalidated).not.toContain(`/${v.id}`)
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PRIVATE, [stranger.id, ` ${stranger.id} `])).toMatchObject({ video: { visibility: VideoVisibility.PRIVATE, allowedUsers: [{ userId: stranger.id }] } })
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PRIVATE, [stranger.id, "no-such-user"])).toEqual(failed("No account has the user ID no-such-user"))
        expect(await db.videoAllowedUser.findMany({ where: { videoId: v.id }, select: { userId: true } })).toEqual([{ userId: stranger.id }])
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PRIVATE, [])).toMatchObject({ video: { allowedUsers: [] } })
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.WORKSPACE, [stranger.id])).toMatchObject({ video: { visibility: VideoVisibility.WORKSPACE, allowedUsers: [] } })
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.PUBLIC, [stranger.id])).toMatchObject({ video: { visibility: VideoVisibility.PUBLIC, allowedUsers: [] } })
        expect(await videos.updateVideoPermissions(v.id, VideoVisibility.FOLDER)).toEqual(failed("Folder visibility needs the video to be in a folder"))
        expect(await videos.updateVideoPermissions(v.id, "EVERYONE" as never)).toEqual(failed("Choose who can watch this video"))
        expect(await videos.updateVideoPermissions(inFolder.id, VideoVisibility.FOLDER)).toMatchObject({ video: { visibility: VideoVisibility.FOLDER } })

        // Workspace owners and admins cannot flip another member's private video to watch it.
        const member = await person("member")
        const wsAdmin = await person("wsAdmin")
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        await join_(owner.workspaceId, wsAdmin, WorkspaceRole.ADMIN)
        const memberPrivate = await video(member, "member-private", {
            visibility: VideoVisibility.PRIVATE,
            workspaceId: owner.workspaceId,
        })
        signIn(owner)
        expect(await videos.updateVideoPermissions(memberPrivate.id, VideoVisibility.WORKSPACE)).toEqual(failed("Permission denied"))
        signIn(wsAdmin, owner.workspaceId)
        expect(await videos.updateVideoPermissions(memberPrivate.id, VideoVisibility.WORKSPACE)).toEqual(failed("Permission denied"))

        // Platform staff outside /admin do not bypass workspace roles.
        const siteAdmin = await person("siteAdmin", Role.ADMIN)
        signIn(siteAdmin)
        expect(await videos.updateVideoDetails(v.id, "Tampered")).toEqual(failed("Permission denied"))
        expect(await videos.deleteVideo(v.id)).toEqual(failed("Permission denied"))

        // A video still processing cannot be deleted. Its folder can, because nothing on disk moves.
        const processing = await video(owner, "encoding", { folderID: f.id })
        await db.video.update({ where: { id: processing.id }, data: { isProcessing: true } })
        signIn(owner)
        expect(await videos.deleteVideo(processing.id)).toEqual(
            failed("Wait for this video to finish processing before deleting it"),
        )
        const { deleteFolderAndReleaseVideos } = await import("@/lib/folder-release")
        expect(await deleteFolderAndReleaseVideos(f.id)).toMatchObject({ ok: true })
        expect(await db.video.findUniqueOrThrow({ where: { id: processing.id } })).toMatchObject({
            folderID: null,
            path: processing.path,
            isProcessing: true,
        })
    })

    it("lets members delete their own videos and workspace admins delete any, but not viewers", async () => {
        const owner = await person("owner")
        const admin = await person("wsadmin")
        const member = await person("member")
        const viewer = await person("viewer")
        await join_(owner.workspaceId, admin, WorkspaceRole.ADMIN)
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        await join_(owner.workspaceId, viewer, WorkspaceRole.VIEWER)
        const ownersVideo = await video(owner, "owners")
        const membersVideo = await video({ ...member, workspaceId: owner.workspaceId }, "members")

        signIn(viewer, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual(failed("Permission denied"))
        signIn(member, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual(failed("Permission denied"))
        expect(await videos.deleteVideo(membersVideo.id)).toEqual({ message: "Moved to trash" })
        expect(state.revalidated).toContain(ROUTES.video(membersVideo.publicId))
        expect(state.revalidated).not.toContain(`/${membersVideo.id}`)
        expect(await videos.restoreVideo(membersVideo.id)).toEqual({ message: "Video restored" })
        expect(await videos.deleteVideo(membersVideo.id)).toEqual({ message: "Moved to trash" })
        expect(await videos.permanentlyDeleteVideo(membersVideo.id)).toEqual({ message: "Video permanently deleted" })
        signIn(admin, owner.workspaceId)
        expect(await videos.deleteVideo(ownersVideo.id)).toEqual({ message: "Moved to trash" })
        expect(await videos.permanentlyDeleteVideo(ownersVideo.id)).toEqual({ message: "Video permanently deleted" })
        expect(await db.video.count()).toBe(0)
    })

    it("takes management of their own videos away from uploaders who left the workspace or became Viewers", async () => {
        const owner = await person("owner")
        const removed = await person("removed")
        const demoted = await person("demoted")
        const member = await person("member")
        for (const who of [removed, demoted, member]) await join_(owner.workspaceId, who, WorkspaceRole.MEMBER)
        const inWorkspace = (who: Person) => ({ ...who, workspaceId: owner.workspaceId })
        const removedVideo = await video(inWorkspace(removed), "removed-clip")
        const demotedVideo = await video(inWorkspace(demoted), "demoted-clip")
        const memberVideo = await video(inWorkspace(member), "member-clip")
        const removedTrashed = await video(inWorkspace(removed), "removed-trashed")
        await db.video.update({ where: { id: removedTrashed.id }, data: { trashedAt: new Date() } })

        await workspaces.leaveWorkspaceRows(owner.workspaceId, removed.id)
        await db.workspaceMember.update({
            where: { workspaceId_userId: { workspaceId: owner.workspaceId, userId: demoted.id } },
            data: { role: WorkspaceRole.VIEWER },
        })

        for (const [who, own] of [[removed, removedVideo], [demoted, demotedVideo]] as const) {
            signIn(who, owner.workspaceId)
            expect(await videos.updateVideoDetails(own.id, "Renamed")).toEqual(failed("Permission denied"))
            expect(await videos.updateVideoPermissions(own.id, VideoVisibility.PUBLIC)).toEqual(failed("Permission denied"))
            expect(await videos.deleteVideo(own.id)).toEqual(failed("Permission denied"))
        }
        signIn(removed, owner.workspaceId)
        expect(await videos.restoreVideo(removedTrashed.id)).toEqual(failed("Permission denied"))
        expect(await videos.permanentlyDeleteVideo(removedTrashed.id)).toEqual(failed("Permission denied"))
        expect(await db.video.findUniqueOrThrow({ where: { id: removedVideo.id } })).toMatchObject({ title: "removed-clip", trashedAt: null })
        expect(await db.video.findUniqueOrThrow({ where: { id: demotedVideo.id } })).toMatchObject({ visibility: VideoVisibility.WORKSPACE, trashedAt: null })

        signIn(member, owner.workspaceId)
        expect(await videos.updateVideoDetails(memberVideo.id, "Renamed")).toMatchObject({ video: { title: "Renamed" } })
        expect(await videos.updateVideoPermissions(memberVideo.id, VideoVisibility.PUBLIC)).toMatchObject({ video: { visibility: VideoVisibility.PUBLIC } })
        expect(await videos.deleteVideo(memberVideo.id)).toEqual({ message: "Moved to trash" })
        expect(await videos.restoreVideo(memberVideo.id)).toEqual({ message: "Video restored" })
    })

    it("removes the stored thumbnail when a video is permanently deleted", async () => {
        const owner = await person("owner")
        const trashed = await video(owner, "thumbed")
        await db.video.update({ where: { id: trashed.id }, data: { thumbnail: "/thumbnails/thumb-key-1", trashedAt: new Date() } })
        state.removedThumbnails = []

        signIn(owner)
        expect(await videos.permanentlyDeleteVideo(trashed.id)).toEqual({ message: "Video permanently deleted" })
        expect(state.removedThumbnails).toEqual(["/thumbnails/thumb-key-1"])
    })
})

describe("uploadVideo", () => {
    it("stores an upload under <workspace>/<video>, workspace-wide by default, and queues it", async () => {
        const owner = await person("owner")
        signIn(owner)
        const result = await videos.uploadVideo("My clip", clip(), "About it")
        if ("error" in result) throw new Error(result.error)

        const match = result.video.path.match(new RegExp(`^/video/${owner.workspaceId}/([0-9a-f-]{36})\\.json/master\\.m3u8$`))
        expect(match).not.toBeNull()
        const id = match![1]
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId, id, "upload.mp4"))).toBe(true)
        expect(JSON.parse(readFileSync(join(testDb.root, "data/json", owner.workspaceId, `${id}.json`), "utf8"))).toEqual({ sequences: [{ clips: [] }] })
        expect(result.video).toMatchObject({
            title: "My clip",
            description: "About it",
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            isProcessing: true,
            visibility: VideoVisibility.WORKSPACE,
            allowedUsers: [],
        })
        expect(state.queueResumed).toBe(1)
    })

    it("stores an upload in a folder under <workspace>/<video>, keeping the folder only as an access link", async () => {
        const owner = await person("owner")
        const someone = await person("someone")
        const f = await folder(owner, "folder-uuid")
        signIn(owner)
        const result = await videos.uploadVideo("In folder", clip(), undefined, String(f.id), VideoVisibility.FOLDER, [someone.id])
        if ("error" in result) throw new Error(result.error)
        const match = result.video.path.match(new RegExp(`^/video/${owner.workspaceId}/([0-9a-f-]{36})\\.json/master\\.m3u8$`))
        expect(match).not.toBeNull()
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId, match![1], "upload.mp4"))).toBe(true)
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId, "folder-uuid"))).toBe(false)
        expect(result.video).toMatchObject({ folderID: f.id, visibility: VideoVisibility.FOLDER, allowedUsers: [] })
    })

    it("rejects an allowed user ID that is not an account, before storing anything", async () => {
        const owner = await person("owner")
        signIn(owner)
        expect(await videos.uploadVideo("Nobody", clip(), undefined, undefined, VideoVisibility.PRIVATE, ["no-such-user"])).toEqual(failed("No account has the user ID no-such-user"))
        expect(await db.video.count()).toBe(0)
        expect(existsSync(join(testDb.root, "data/vod", owner.workspaceId))).toBe(false)
    })

    it("rejects invalid files, foreign folders, folders you are not in, Folder scope without a folder, and viewers", async () => {
        const owner = await person("owner")
        const other = await person("other")
        const member = await person("member")
        const viewer = await person("viewer")
        await join_(owner.workspaceId, member, WorkspaceRole.MEMBER)
        await join_(owner.workspaceId, viewer, WorkspaceRole.VIEWER)
        const foreign = await folder(other, "foreign")
        const ownersOnly = await folder(owner, "owners-only")

        signIn(owner)
        expect(await videos.uploadVideo("x", clip())).toEqual(failed("Title must be 2 to 50 characters"))
        expect(await videos.uploadVideo("Picture", clip("a.png", "image/png"))).toEqual(failed("Please upload a valid video file."))
        expect(await videos.uploadVideo("Wrong folder", clip(), undefined, String(foreign.id))).toEqual(failed("That folder is not in this workspace"))
        expect(await videos.uploadVideo("No folder", clip(), undefined, undefined, VideoVisibility.FOLDER)).toEqual(failed("Folder visibility needs the video to be in a folder"))

        signIn(member, owner.workspaceId)
        expect(await videos.uploadVideo("Not mine", clip(), undefined, String(ownersOnly.id))).toEqual(failed("You are not a member of that folder"))

        signIn(viewer, owner.workspaceId)
        expect(await videos.uploadVideo("Viewer clip", clip())).toEqual(failed("You do not have permission to upload videos in this workspace"))

        const guest = await person("guest", Role.VIEWER)
        signIn(guest)
        expect(await videos.uploadVideo("Guest clip", clip())).toEqual(failed("You do not have permission to upload videos in this workspace"))
        expect(await db.video.count()).toBe(0)
        expect(state.queueResumed).toBe(0)
    })
})

describe("public API", () => {
    async function get(path: string) {
        return api.GET(new Request(`http://localhost${path}`) as never)
    }

    it("lists public videos and hides the rest by id, without folder names", async () => {
        const owner = await person("owner")
        const f = await folder(owner, "named")
        const pub = await video(owner, "pub", { visibility: VideoVisibility.PUBLIC, folderID: f.id })
        const ws = await video(owner, "ws", { visibility: VideoVisibility.WORKSPACE })

        const list = await get("/api/videos")
        expect(list.status).toBe(200)
        const rows = (await list.json()) as Record<string, unknown>[]
        expect(rows.map((item) => item.title)).toEqual(["pub"])
        for (const field of ["filename", "ownerId", "folderID", "storageBytes", "visibility", "trashedAt", "updatedAt"]) {
            expect(rows[0], field).not.toHaveProperty(field)
        }

        const one = await get(`/api/videos/${pub.publicId}`)
        expect(one.status).toBe(200)
        expect(await one.json()).not.toHaveProperty("folder")
        expect((await get(`/api/videos/${ws.publicId}`)).status).toBe(404)
        expect((await get(`/api/videos/${pub.id}`)).status).toBe(404)
        expect((await get("/api/videos/abc")).status).toBe(404)
        expect((await get("/api/videos/0")).status).toBe(404)
    })

    it("never returns the uploader's account details or the allowed list", async () => {
        const owner = await person("owner")
        await db.user.update({ where: { id: owner.id }, data: { hashedPassword: "secret-hash" } })
        const pub = await video(owner, "pub", { visibility: VideoVisibility.PUBLIC })

        const body = await (await get(`/api/videos/${pub.publicId}`)).json() as Record<string, unknown>
        expect(body.owner).toEqual({ id: owner.id, name: "owner" })
        expect(JSON.stringify(body)).not.toContain("secret-hash")
        expect(JSON.stringify(body)).not.toContain(owner.email)
        for (const field of ["allowedUsers", "folderID", "folder", "filename", "ownerId"]) {
            expect(body, field).not.toHaveProperty(field)
        }
    })

    it("returns a structured 500 JSON error when a route handler throws", async () => {
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)
        const findSpy = vi.spyOn(db.video, "findMany").mockRejectedValueOnce(new Error("boom"))
        try {
            const response = await get("/api/videos")
            expect(response.status).toBe(500)
            expect(await response.json()).toEqual({ error: "Internal server error" })
        } finally {
            findSpy.mockRestore()
            errorSpy.mockRestore()
        }
    })

    it("revalidates only for the app's own calls", async () => {
        const { INTERNAL_TOKEN_HEADER, internalRequestToken } = await import("@/lib/internal-request")
        const call = (headers: Record<string, string> = {}, path = "/home") =>
            api.GET(new Request(`http://localhost/api/revalidate?path=${encodeURIComponent(path)}`, { headers }) as never)

        expect((await call()).status).toBe(403)
        expect((await call({ [INTERNAL_TOKEN_HEADER]: "wrong" })).status).toBe(403)
        expect((await call({ [INTERNAL_TOKEN_HEADER]: internalRequestToken() })).status).toBe(200)
    })
})

describe("thumbnails", () => {
    async function thumbnail(publicId: string) {
        const { NextRequest } = await import("next/server")
        return previews.GET(new NextRequest(`http://localhost/previews/${publicId}?kind=thumbnail`), {
            params: Promise.resolve({ id: publicId }),
        })
    }

    it("serves a thumbnail only to people who can watch the video", async () => {
        const owner = await person("owner")
        const stranger = await person("stranger")
        const priv = await video(owner, "priv", { visibility: VideoVisibility.PRIVATE })
        const pub = await video(owner, "pub", { visibility: VideoVisibility.PUBLIC })
        await db.video.updateMany({ data: { thumbnail: "/thumbnails/abc-123" } })

        const anonymous = await thumbnail(pub.publicId)
        expect(anonymous.status).toBe(200)
        expect(anonymous.headers.get("content-type")).toBe("image/webp")
        expect(anonymous.headers.get("cache-control")).toContain("private")

        expect((await thumbnail(priv.publicId)).status).toBe(404)
        signIn(stranger)
        expect((await thumbnail(priv.publicId)).status).toBe(404)
        signIn(owner)
        expect((await thumbnail(priv.publicId)).status).toBe(200)
    })

    it("refuses a stored thumbnail value that is not a plain key", async () => {
        const owner = await person("owner")
        const pub = await video(owner, "pub", { visibility: VideoVisibility.PUBLIC })
        await db.video.update({ where: { id: pub.id }, data: { thumbnail: "/thumbnails/../secret" } })
        expect((await thumbnail(pub.publicId)).status).toBe(404)
    })
})
