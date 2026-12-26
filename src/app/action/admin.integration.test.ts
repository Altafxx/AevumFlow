import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { ROUTES } from "@/lib/routes"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { VideoVisibility } from "@/lib/video-visibility"
import { ADMIN_DIRECTORY_PAGE_SIZE } from "@/components/admin/v1/types"
import { ProcessingJobStatus, ProcessingJobType } from "@/generated/prisma/enums"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    queue: { running: false, currentId: null as number | null, stage: null as string | null },
    workspaceCookie: undefined as string | undefined,
    mail: { available: false, fail: false, sent: [] as { to: string; subject: string; text: string; html: string }[] },
}))

vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    mailDeliveryAvailable: async () => state.mail.available,
    sendMail: async (message: { to: string; subject: string; text: string; html: string }) => {
        if (state.mail.fail) throw new Error("SMTP connection refused")
        state.mail.sent.push(message)
    },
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
vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
        throw new Error(`REDIRECT ${url}`)
    },
}))
vi.mock("@/lib/video-queue", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/video-queue")>()),
    readVideoQueueActivity: () => state.queue,
}))

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let admin: typeof import("@/app/action/admin-reads") &
    typeof import("@/app/action/admin-directory") &
    typeof import("@/app/action/admin-users") &
    typeof import("@/app/action/admin-content") &
    typeof import("@/app/action/admin-bulk")
let ownUsage: typeof import("@/lib/own-usage")
let workspaceUsage: typeof import("@/lib/workspace-usage")
let statisticsScopes: typeof import("@/lib/statistics-scopes")
let workspaces: typeof import("@/lib/workspace")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    admin = {
        ...(await import("@/app/action/admin-reads")),
        ...(await import("@/app/action/admin-directory")),
        ...(await import("@/app/action/admin-users")),
        ...(await import("@/app/action/admin-content")),
        ...(await import("@/app/action/admin-bulk")),
    }
    ownUsage = await import("@/lib/own-usage")
    workspaceUsage = await import("@/lib/workspace-usage")
    statisticsScopes = await import("@/lib/statistics-scopes")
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
    state.queue = { running: false, currentId: null, stage: null }
    state.workspaceCookie = undefined
    state.mail = { available: false, fail: false, sent: [] }
})

async function account(id: string, role: Role) {
    const user = await db.user.create({ data: { id, email: `${id}@example.test`, name: id, role } })
    const workspaceId = await workspaces.createPersonalWorkspace(user.id)
    if (!workspaceId) throw new Error("workspace was not created")
    return { ...user, workspaceId }
}

function signIn(user: { id: string; email: string | null }) {
    state.session = { user: { id: user.id, email: user.email ?? "" } }
}

async function folder(owner: { id: string; workspaceId: string }, name: string, slug = name) {
    return db.folder.create({ data: { name, path: `/${owner.workspaceId}/${slug}`, ownerId: owner.id, workspaceId: owner.workspaceId } })
}

async function video(owner: { id: string; workspaceId: string }, key: string, extra: { folderID?: number; viewCount?: number; isProcessing?: boolean; visibility?: VideoVisibility; trashedAt?: Date } = {}) {
    return db.video.create({
        data: {
            title: key,
            filename: `${key}.mp4`,
            path: `/video/${key}.json/master.m3u8`,
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            isProcessing: extra.isProcessing ?? false,
            ...extra,
        },
    })
}

function writeBytes(relative: string, bytes: number) {
    const target = join(testDb.root, relative)
    mkdirSync(join(target, ".."), { recursive: true })
    writeFileSync(target, Buffer.alloc(bytes))
}

async function redirectOf(action: () => Promise<unknown>) {
    try {
        await action()
    } catch (error) {
        return error instanceof Error ? error.message.replace(/^REDIRECT /, "") : null
    }
    return null
}

/** The super admin, a regular admin and a regular user. */
async function staff() {
    return {
        superAdmin: await account("root", Role.SUPER_ADMIN),
        admin: await account("admin", Role.ADMIN),
        user: await account("user", Role.USER),
    }
}

describe("admin access", () => {
    it("sends signed-out visitors to the admin login and non-staff home", async () => {
        expect(await redirectOf(() => admin.fetchAdminDirectory())).toBe(ROUTES.adminLoginFrom(ROUTES.admin))
        expect(await redirectOf(() => admin.fetchUsageStatistics())).toBe(ROUTES.adminLoginFrom(ROUTES.adminStatistics))
        signIn(await account("user", Role.USER))
        expect(await redirectOf(() => admin.fetchAdminDirectory())).toBe(ROUTES.home)
        expect(await redirectOf(() => admin.fetchVideoQueue())).toBe(ROUTES.home)
    })

    it("lists videos, folders with their workspace, and users for staff", async () => {
        const { admin: staffAdmin, user } = await staff()
        const f = await folder(user, "Trips")
        await video(user, `${user.workspaceId}/trips/v1`, { folderID: f.id })
        signIn(staffAdmin)

        const { directory, actorRole } = await admin.fetchAdminDirectory()
        expect(actorRole).toBe(Role.ADMIN)
        expect(directory.folders).toEqual([expect.objectContaining({ name: "Trips", visibility: "INVITATION", videoCount: 1, memberCount: 0, ownerName: "user", workspaceName: "user's workspace" })])
        expect(directory.videos).toEqual([expect.objectContaining({ folderName: "Trips", ownerName: "user", visibility: VideoVisibility.WORKSPACE, inFolder: true })])
        expect(directory.users.map((item) => item.email)).toEqual(["admin@example.test", "root@example.test", "user@example.test"])
        expect(directory.users.every((item) => typeof item.username === "string" && item.username.length > 0)).toBe(true)
    })

    it("pages the directory tables and counts totals in the database", async () => {
        const { admin: staffAdmin, user } = await staff()
        for (let index = 0; index < ADMIN_DIRECTORY_PAGE_SIZE + 2; index++) {
            await video(user, `ws/page-${index}`)
        }
        await video(user, "ws/gone", { trashedAt: new Date() })
        signIn(staffAdmin)

        const { directory } = await admin.fetchAdminDirectory()
        expect(directory.videos).toHaveLength(ADMIN_DIRECTORY_PAGE_SIZE)
        expect(directory.counts.videos).toBe(ADMIN_DIRECTORY_PAGE_SIZE + 2)
        expect(directory.counts.trashed).toBe(1)
        expect(directory.trashed.map((item) => item.title)).toEqual(["ws/gone"])

        const rest = await admin.fetchAdminDirectoryPage("videos", directory.videos.length)
        expect(rest).toHaveLength(2)
        const ids = new Set([...directory.videos, ...rest].map((item) => item.id))
        expect(ids.size).toBe(ADMIN_DIRECTORY_PAGE_SIZE + 2)
        expect(await admin.fetchAdminDirectoryPage("videos", ADMIN_DIRECTORY_PAGE_SIZE + 2)).toEqual([])
    })

    it("searches the Videos table by title or uploader, keeps trashed videos out, and pages through the matches", async () => {
        const { admin: staffAdmin, superAdmin, user } = await staff()
        for (let index = 0; index < ADMIN_DIRECTORY_PAGE_SIZE + 1; index++) {
            await video(user, `ws/match-${index}`, { visibility: VideoVisibility.PRIVATE })
        }
        await video(superAdmin, "ws/root-clip")
        await video(user, "ws/match-trashed", { trashedAt: new Date() })
        signIn(staffAdmin)

        const query = new URLSearchParams({ q: "match" }).toString()
        const { directory } = await admin.fetchAdminDirectory(query)
        expect(directory.counts.videos).toBe(ADMIN_DIRECTORY_PAGE_SIZE + 2)
        expect(directory.counts.videosMatching).toBe(ADMIN_DIRECTORY_PAGE_SIZE + 1)
        expect(directory.videos).toHaveLength(ADMIN_DIRECTORY_PAGE_SIZE)
        const rest = await admin.fetchAdminDirectoryPage("videos", directory.videos.length, query)
        expect((rest as { title: string }[]).map((item) => item.title)).toEqual([expect.stringMatching(/^ws\/match-\d+$/)])

        const byEmail = await admin.fetchAdminDirectory(new URLSearchParams({ q: "root@example" }).toString())
        expect(byEmail.directory.videos.map((item) => item.title)).toEqual(["ws/root-clip"])
        expect(byEmail.directory.counts.videosMatching).toBe(1)

        const unfiltered = await admin.fetchAdminDirectory()
        expect(unfiltered.directory.counts.videosMatching).toBe(unfiltered.directory.counts.videos)
    })

    it("shows the processing queue in upload order with the running job", async () => {
        const { admin: staffAdmin, user } = await staff()
        const first = await video(user, "ws/q1", { isProcessing: true })
        const second = await video(user, "ws/q2", { isProcessing: true })
        await video(user, "ws/done")
        state.queue = { running: true, currentId: first.id, stage: "720p" }
        signIn(staffAdmin)

        expect(await admin.fetchVideoQueue()).toEqual([
            expect.objectContaining({ id: first.id, state: "running", position: 1, resolution: "720p" }),
            expect.objectContaining({ id: second.id, state: "waiting", position: 2, resolution: null }),
        ])
    })

    it("lists failed jobs after the queue with their failed stage and whether the upload can be retried", async () => {
        const { admin: staffAdmin, user } = await staff()
        const running = await video(user, `${user.workspaceId}/run`, { isProcessing: true })
        const failed = await video(user, `${user.workspaceId}/broken`)
        const gone = await video(user, `${user.workspaceId}/gone`)
        const trashed = await video(user, `${user.workspaceId}/trashed`)
        await db.video.update({ where: { id: trashed.id }, data: { trashedAt: new Date() } })
        writeBytes(`data/vod/${user.workspaceId}/broken/upload.mp4`, 1)
        await db.processingJob.createMany({
            data: [
                { videoId: failed.id, type: ProcessingJobType.ENCODE, status: ProcessingJobStatus.FAILED, stage: "720p" },
                { videoId: failed.id, type: ProcessingJobType.THUMBNAIL, status: ProcessingJobStatus.FAILED, stage: null },
                { videoId: gone.id, type: ProcessingJobType.ENCODE, status: ProcessingJobStatus.FAILED, stage: "Preview" },
                { videoId: gone.id, type: ProcessingJobType.THUMBNAIL, status: ProcessingJobStatus.COMPLETED },
                { videoId: trashed.id, type: ProcessingJobType.ENCODE, status: ProcessingJobStatus.FAILED },
            ],
        })
        state.queue = { running: true, currentId: running.id, stage: "1080p" }
        signIn(staffAdmin)

        expect(await admin.fetchVideoQueue()).toEqual([
            expect.objectContaining({ id: running.id, state: "running", position: 1, retryable: false }),
            expect.objectContaining({ id: failed.id, state: "failed", position: null, resolution: "720p, Thumbnail", retryable: true }),
            expect.objectContaining({ id: gone.id, state: "failed", position: null, resolution: "Preview", retryable: false }),
        ])
    })
})

describe("usage statistics", () => {
    it("adds up storage per video, folder and account", async () => {
        const { admin: staffAdmin, user } = await staff()
        const f = await folder(user, "Trips")
        const a = await video(user, `${user.workspaceId}/trips/a`, { folderID: f.id, viewCount: 5 })
        const b = await video(user, `${user.workspaceId}/b`, { viewCount: 9 })
        writeBytes(`data/vod/${user.workspaceId}/trips/a/360p.mp4`, 100)
        writeBytes(`data/json/${user.workspaceId}/trips/a.json`, 10)
        writeBytes(`data/vod/${user.workspaceId}/b/360p.mp4`, 40)
        await db.apiKey.create({ data: { userId: user.id, name: "k", prefix: "af_x", keyHash: "h1", useCount: 3 } })
        signIn(staffAdmin)

        const { stats } = await admin.fetchUsageStatistics()
        expect(stats.videos.map((item) => [item.id, item.storageBytes])).toEqual([[b.id, 40], [a.id, 110]])
        expect(stats.videos.every((item) => item.workspaceName === "user's workspace")).toBe(true)
        expect(stats.folders).toEqual([expect.objectContaining({ name: "Trips", workspaceName: "user's workspace", storageBytes: 110, videoCount: 1 })])
        expect(stats.accounts.find((item) => item.id === user.id)?.storageBytes).toBe(150)
        expect(stats.apiKeys).toEqual([expect.objectContaining({ name: "k", useCount: 3, ownerName: "user" })])
        expect(stats.workspaces.find((item) => item.id === user.workspaceId)).toEqual(expect.objectContaining({
            name: "user's workspace",
            ownerName: "user",
            memberCount: 1,
            folderCount: 1,
            videoCount: 2,
            viewCount: 14,
            storageBytes: 150,
        }))
        expect(stats.workspaces.find((item) => item.id === staffAdmin.workspaceId)).toEqual(expect.objectContaining({ videoCount: 0, storageBytes: 0 }))
    })

    it("shows a workspace's Owner and Admins every video, folder, and member in it", async () => {
        const { user: owner, admin: other } = await staff()
        const helper = await account("helper", Role.USER)
        const viewer = await account("viewer", Role.USER)
        await db.workspaceMember.createMany({
            data: [
                { workspaceId: owner.workspaceId, userId: helper.id, role: WorkspaceRole.ADMIN },
                { workspaceId: owner.workspaceId, userId: viewer.id, role: WorkspaceRole.VIEWER },
            ],
        })
        const f = await folder(owner, "Locked")
        await video(owner, `${owner.workspaceId}/locked/a`, { folderID: f.id, visibility: VideoVisibility.FOLDER, viewCount: 2 })
        await video({ id: helper.id, workspaceId: owner.workspaceId }, `${owner.workspaceId}/b`, { visibility: VideoVisibility.PRIVATE, viewCount: 4 })
        await video(other, "elsewhere")
        writeBytes(`data/vod/${owner.workspaceId}/locked/a/360p.mp4`, 70)

        state.workspaceCookie = owner.workspaceId
        signIn(viewer)
        expect(await workspaceUsage.fetchWorkspaceUsageStatistics()).toBeNull()
        expect(await statisticsScopes.availableStatisticsScopes()).toEqual(["personal"])

        signIn(helper)
        const usage = await workspaceUsage.fetchWorkspaceUsageStatistics()
        expect(usage?.workspaceName).toBe("user's workspace")
        expect(usage?.stats.videos.map((item) => item.title).sort()).toEqual([`${owner.workspaceId}/b`, `${owner.workspaceId}/locked/a`])
        expect(usage?.stats.folders).toEqual([expect.objectContaining({ name: "Locked", storageBytes: 70, videoCount: 1 })])
        expect(usage?.stats.accounts.map((item) => [item.name, item.workspaceRole, item.videoCount]).sort()).toEqual([
            ["helper", Role.ADMIN, 1],
            ["user", WorkspaceRole.OWNER, 1],
            ["viewer", Role.VIEWER, 0],
        ])
        expect(usage?.stats.apiKeys).toEqual([])
        expect(await statisticsScopes.availableStatisticsScopes()).toEqual(["personal", "workspace"])

        signIn(other)
        expect(await statisticsScopes.availableStatisticsScopes()).toEqual(["personal", "workspace", "admin"])
    })

    it("shows signed-in users only their own videos, folders and keys", async () => {
        const { user, admin: other } = await staff()
        await folder(user, "Mine")
        await video(user, "ws/mine")
        await folder(other, "Theirs")
        await video(other, "ws/theirs")
        await db.apiKey.create({ data: { userId: user.id, name: "mine", prefix: "af_m", keyHash: "hm" } })
        await db.apiKey.create({ data: { userId: other.id, name: "theirs", prefix: "af_t", keyHash: "ht" } })

        expect(await ownUsage.fetchOwnUsageStatistics()).toBeNull()
        signIn(await account("guest", Role.VIEWER))
        expect(await ownUsage.fetchOwnUsageStatistics()).toBeNull()

        signIn(user)
        const stats = await ownUsage.fetchOwnUsageStatistics()
        expect(stats?.videos.map((item) => [item.title, item.workspaceName])).toEqual([["ws/mine", "user's workspace"]])
        expect(stats?.folders.map((item) => [item.name, item.workspaceName])).toEqual([["Mine", "user's workspace"]])
        expect(stats?.workspaces).toEqual([])
        expect(stats?.apiKeys.map((item) => item.name)).toEqual(["mine"])
        expect(stats?.accounts).toEqual([])
    })
})

describe("account management", () => {
    it("lets staff change roles within their ceiling", async () => {
        const { admin: staffAdmin, user } = await staff()
        signIn(user)
        expect(await admin.updateUserRole(staffAdmin.id, Role.VIEWER)).toEqual({ error: "Permission denied" })

        signIn(staffAdmin)
        expect(await admin.updateUserRole(user.id, "OWNER")).toEqual({ error: "Unknown role" })
        expect(await admin.updateUserRole(user.id, Role.SUPER_ADMIN)).toEqual({ error: expect.stringContaining("up to your own role") })
        expect(await admin.updateUserRole(user.id, Role.ADMIN)).toEqual({ ok: true, transferred: false })
    })

    it("lets only the super admin edit account details", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        signIn(staffAdmin)
        const profile = (firstName: string, lastName: string, email: string, middleName = "") => ({ firstName, middleName, lastName, email })
        expect(await admin.updateUserProfile(user.id, profile("X", "Y", "x@example.test"))).toEqual({ error: expect.stringContaining("Only the super admin") })

        signIn(superAdmin)
        expect(await admin.updateUserProfile(user.id, profile("", "Y", "x@example.test"))).toEqual({ error: "First name is required" })
        expect(await admin.updateUserProfile(user.id, profile("X", "", "x@example.test"))).toEqual({ error: "Last name is required" })
        vi.spyOn(console, "error").mockImplementationOnce(() => undefined)
        expect(await admin.updateUserProfile(user.id, profile("X", "Y", "admin@example.test"))).toEqual({ error: expect.stringContaining("already used") })
        expect(await admin.updateUserProfile(user.id, profile(" New ", " Name ", "NEW@example.test", " Mid "))).toEqual({ ok: true })
        expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
            firstName: "New",
            middleName: "Mid",
            lastName: "Name",
            name: "New Mid Name",
            email: "new@example.test",
        })
    })

    it("lets only the super admin disable API keys", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const key = await db.apiKey.create({ data: { userId: user.id, name: "k", prefix: "af_x", keyHash: "h" } })
        signIn(staffAdmin)
        expect(await admin.disableApiKey(key.id)).toEqual({ error: expect.stringContaining("Only the super admin") })

        signIn(superAdmin)
        expect(await admin.disableApiKey(key.id)).toEqual({ ok: true })
        expect((await db.apiKey.findUniqueOrThrow({ where: { id: key.id } })).revokedAt).not.toBeNull()
        expect(await admin.disableApiKey(key.id)).toEqual({ error: "That API key is already disabled" })
    })
})

describe("video and folder management", () => {
    it("lets only the super admin edit videos", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const v = await video(user, "ws/edit")
        signIn(staffAdmin)
        expect(await admin.updateAdminVideo(v.id, "New title", "", VideoVisibility.PRIVATE)).toEqual({ error: expect.stringContaining("Only the super admin") })

        signIn(superAdmin)
        expect(await admin.updateAdminVideo(v.id, "x", "", VideoVisibility.PRIVATE)).toEqual({ error: "Title must be 2 to 120 characters" })
        expect(await admin.updateAdminVideo(9999, "New title", "", VideoVisibility.PRIVATE)).toEqual({ error: "Video not found" })
        expect(await admin.updateAdminVideo(v.id, "New title", "", VideoVisibility.FOLDER)).toEqual({ error: "Folder visibility needs the video to be in a folder" })
        expect(await admin.updateAdminVideo(v.id, " New title ", "  ", VideoVisibility.PRIVATE)).toEqual({ ok: true })
        expect(await db.video.findUniqueOrThrow({ where: { id: v.id } })).toMatchObject({ title: "New title", description: null, visibility: VideoVisibility.PRIVATE })

        const friend = await db.user.create({ data: { email: "friend@example.test" } })
        await db.video.update({ where: { id: v.id }, data: { allowedUsers: { create: { userId: friend.id } } } })
        expect(await admin.updateAdminVideo(v.id, "New title", "", VideoVisibility.PRIVATE)).toEqual({ ok: true })
        expect(await db.videoAllowedUser.count({ where: { videoId: v.id } })).toBe(1)
        expect(await admin.updateAdminVideo(v.id, "New title", "", VideoVisibility.WORKSPACE)).toEqual({ ok: true })
        expect(await db.video.findUniqueOrThrow({ where: { id: v.id }, include: { allowedUsers: true } })).toMatchObject({ visibility: VideoVisibility.WORKSPACE, allowedUsers: [] })
        await db.video.update({ where: { id: v.id }, data: { allowedUsers: { create: { userId: friend.id } } } })
        expect(await admin.updateAdminVideo(v.id, "New title", "", VideoVisibility.PUBLIC)).toEqual({ ok: true })
        expect(await db.video.findUniqueOrThrow({ where: { id: v.id }, include: { allowedUsers: true } })).toMatchObject({ visibility: VideoVisibility.PUBLIC, allowedUsers: [] })
    })

    it("lets only the super admin trash, restore, and permanently delete videos", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const key = `${user.workspaceId}/gone`
        const v = await video(user, key)
        writeBytes(`data/vod/${key}/360p.mp4`, 1)
        writeBytes(`data/json/${key}.json`, 1)

        signIn(staffAdmin)
        expect(await admin.deleteAdminVideo(v.id)).toEqual({ error: expect.stringContaining("Only the super admin") })
        signIn(superAdmin)
        expect(await admin.deleteAdminVideo(9999)).toEqual({ error: "Video not found" })
        expect(await admin.deleteAdminVideo(v.id)).toEqual({ ok: true })
        expect((await db.video.findUniqueOrThrow({ where: { id: v.id } })).trashedAt).not.toBeNull()
        expect(existsSync(join(testDb.root, "data/vod", key))).toBe(true)

        expect(await admin.restoreAdminVideo(v.id)).toEqual({ ok: true })
        expect((await db.video.findUniqueOrThrow({ where: { id: v.id } })).trashedAt).toBeNull()

        expect(await admin.deleteAdminVideo(v.id)).toEqual({ ok: true })
        expect(await admin.permanentlyDeleteAdminVideo(v.id)).toEqual({ ok: true })
        expect(await db.video.count()).toBe(0)
        expect(existsSync(join(testDb.root, "data/vod", key))).toBe(false)
        expect(existsSync(join(testDb.root, "data/json", `${key}.json`))).toBe(false)
    })

    it("renames folders without moving storage, keeping names unique per workspace", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const trips = await folder(user, "Trips")
        await folder(user, "Work")
        await folder(staffAdmin, "Holidays")

        signIn(staffAdmin)
        expect(await admin.updateAdminFolder(trips.id, "Renamed")).toEqual({ error: expect.stringContaining("Only the super admin") })

        signIn(superAdmin)
        expect(await admin.updateAdminFolder(trips.id, "  ")).toEqual({ error: expect.stringContaining("Enter a folder name") })
        expect(await admin.updateAdminFolder(9999, "X")).toEqual({ error: "Folder not found" })
        expect(await admin.updateAdminFolder(trips.id, "Work")).toEqual({ error: expect.stringContaining("already exists") })
        expect(await admin.updateAdminFolder(trips.id, "Holidays")).toEqual({ ok: true })
        expect(await db.folder.findUniqueOrThrow({ where: { id: trips.id } })).toMatchObject({ name: "Holidays", path: trips.path })
    })

    it("lets only the super admin delete folders, taking their videos out in place and folder-only videos to private", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const trips = await folder(user, "Trips", "trips-uuid")
        const v = await video(user, `${user.workspaceId}/trips-uuid/v1`, { folderID: trips.id })
        const folderOnly = await video(user, `${user.workspaceId}/trips-uuid/v2`, { folderID: trips.id, visibility: VideoVisibility.FOLDER })

        signIn(staffAdmin)
        expect(await admin.deleteAdminFolder(trips.id)).toEqual({ error: expect.stringContaining("Only the super admin") })
        signIn(superAdmin)
        expect(await admin.deleteAdminFolder(trips.id)).toEqual({ ok: true })
        expect(await db.folder.count({ where: { id: trips.id } })).toBe(0)
        expect(await db.video.findUniqueOrThrow({ where: { id: v.id } })).toMatchObject({
            folderID: null,
            path: v.path,
            visibility: VideoVisibility.WORKSPACE,
        })
        expect(await db.video.findUniqueOrThrow({ where: { id: folderOnly.id } })).toMatchObject({ folderID: null, visibility: VideoVisibility.PRIVATE })
    })

    it("lets staff ban and unban lower-ranked users, revoking active sessions and blocking personal API keys", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const { createApiKeyForUser, viewerForApiKey } = await import("@/lib/api-key")
        const createdKey = await createApiKeyForUser(user.id, "Personal key")
        if ("error" in createdKey) throw new Error(createdKey.error)

        await db.userSession.create({
            data: { userId: user.id, expiresAt: new Date(Date.now() + 60_000) },
        })

        // Non-staff cannot ban
        signIn(user)
        expect(await admin.banUser(staffAdmin.id)).toEqual({ error: "Permission denied" })

        // Admin cannot ban self or super admin
        signIn(staffAdmin)
        expect(await admin.banUser(staffAdmin.id)).toEqual({ error: "You cannot ban your own account" })
        expect(await admin.banUser(superAdmin.id)).toEqual({ error: "You can only ban accounts below your role" })

        // Admin bans a regular user
        expect(await admin.banUser(user.id, "  Spam uploads  ")).toEqual({ ok: true, notice: "not-requested" })
        const bannedRow = await db.user.findUniqueOrThrow({ where: { id: user.id } })
        expect(bannedRow.bannedAt).not.toBeNull()
        expect(bannedRow.banReason).toBe("Spam uploads")

        // Active sessions are revoked and personal API keys stop working
        expect(await db.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0)
        expect(await viewerForApiKey(createdKey.secret)).toBeNull()

        // Already banned
        expect(await admin.banUser(user.id)).toEqual({ error: "That account is already banned" })

        // Unban restores personal API key access
        expect(await admin.unbanUser(user.id)).toEqual({ ok: true, notice: "not-requested" })
        const unbannedRow = await db.user.findUniqueOrThrow({ where: { id: user.id } })
        expect(unbannedRow.bannedAt).toBeNull()
        expect(unbannedRow.banExpiresAt).toBeNull()
        expect(unbannedRow.banReason).toBeNull()
        expect(await viewerForApiKey(createdKey.secret)).toMatchObject({ kind: "user", userId: user.id })

        // Temporary ban sets banExpiresAt and automatically lifts once expired
        expect(await admin.banUser(user.id, "Cooldown", "24h")).toEqual({ ok: true, notice: "not-requested" })
        const tempBanned = await db.user.findUniqueOrThrow({ where: { id: user.id } })
        expect(tempBanned.banExpiresAt).not.toBeNull()
        expect(await viewerForApiKey(createdKey.secret)).toBeNull()

        // Simulate expiry in the past: personal API key works again and user can be re-banned
        await db.user.update({
            where: { id: user.id },
            data: { banExpiresAt: new Date(Date.now() - 1000) },
        })
        expect(await viewerForApiKey(createdKey.secret)).toMatchObject({ kind: "user", userId: user.id })
        expect(await admin.banUser(user.id, "Repeat offense", "7d")).toEqual({ ok: true, notice: "not-requested" })
    })

    it("emails a ban or unban notice only when asked, to a verified address, and never undoes the ban when sending fails", async () => {
        const { admin: staffAdmin, user } = await staff()
        const unverified = await account("unverified", Role.USER)
        await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } })
        await db.user.update({ where: { id: unverified.id }, data: { emailVerified: null } })
        signIn(staffAdmin)

        // Mail off: the ban still happens and nothing is sent.
        expect(await admin.banUser(user.id, "Spam", "24h", true)).toEqual({ ok: true, notice: "unavailable" })
        expect(state.mail.sent).toEqual([])
        expect(await admin.unbanUser(user.id)).toEqual({ ok: true, notice: "not-requested" })

        state.mail.available = true
        expect(await admin.banUser(user.id, "Spam <b>uploads</b>", "24h", true)).toEqual({ ok: true, notice: "sent" })
        expect(state.mail.sent).toHaveLength(1)
        const [banMail] = state.mail.sent
        expect(banMail.to).toBe("user@example.test")
        expect(banMail.subject).toBe("Your AevumFlow account is suspended")
        expect(banMail.text).toContain("Reason: Spam <b>uploads</b>")
        expect(banMail.text).toMatch(/Ends .+ UTC\./)
        expect(banMail.html).toContain("Spam &lt;b&gt;uploads&lt;/b&gt;")
        expect(banMail.html).not.toContain("<b>uploads</b>")

        expect(await admin.unbanUser(user.id, true)).toEqual({ ok: true, notice: "sent" })
        expect(state.mail.sent[1]).toMatchObject({ to: "user@example.test", subject: "Your AevumFlow account is active again" })
        expect(state.mail.sent[1].text).toContain("/login")

        // Not asked: nothing is sent, even with mail on. A non-boolean flag counts as not asked.
        expect(await admin.banUser(user.id)).toEqual({ ok: true, notice: "not-requested" })
        expect(await admin.unbanUser(user.id, "yes" as unknown as boolean)).toEqual({ ok: true, notice: "not-requested" })
        expect(state.mail.sent).toHaveLength(2)

        // Unverified address: no notice.
        expect(await admin.banUser(unverified.id, undefined, undefined, true)).toEqual({ ok: true, notice: "unavailable" })
        expect(state.mail.sent).toHaveLength(2)

        // Delivery failure: the ban is saved and reported as failed.
        state.mail.fail = true
        expect(await admin.banUser(user.id, undefined, "permanent", true)).toEqual({ ok: true, notice: "failed" })
        const row = await db.user.findUniqueOrThrow({ where: { id: user.id } })
        expect(row.bannedAt).not.toBeNull()
        expect(row.banExpiresAt).toBeNull()
        expect(await db.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0)
    })

    it("bulk trashes, restores, and permanently deletes videos for super admin only, skipping ineligible rows", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const readyA = await db.video.create({
            data: { title: "Bulk A", filename: "a.mp4", path: `${user.workspaceId}/bulk-a`, ownerId: user.id, workspaceId: user.workspaceId, isReady: true, isProcessing: false },
        })
        const readyB = await db.video.create({
            data: { title: "Bulk B", filename: "b.mp4", path: `${user.workspaceId}/bulk-b`, ownerId: user.id, workspaceId: user.workspaceId, isReady: true, isProcessing: false },
        })
        const processing = await db.video.create({
            data: { title: "Bulk Proc", filename: "p.mp4", path: `${user.workspaceId}/bulk-p`, ownerId: user.id, workspaceId: user.workspaceId, isReady: false, isProcessing: true },
        })
        const alreadyTrashed = await db.video.create({
            data: { title: "Bulk Old", filename: "o.mp4", path: `${user.workspaceId}/bulk-o`, ownerId: user.id, workspaceId: user.workspaceId, isReady: true, isProcessing: false, trashedAt: new Date() },
        })

        // Regular admin is refused
        signIn(staffAdmin)
        expect(await admin.bulkTrashAdminVideos([readyA.id])).toEqual({ error: expect.stringMatching(/super admin/i) })
        expect(await admin.bulkRestoreAdminVideos([alreadyTrashed.id])).toEqual({ error: expect.stringMatching(/super admin/i) })
        expect(await admin.bulkPermanentlyDeleteAdminVideos([alreadyTrashed.id])).toEqual({ error: expect.stringMatching(/super admin/i) })

        // Super admin: invalid lists are rejected
        signIn(superAdmin)
        expect(await admin.bulkTrashAdminVideos([])).toEqual({ error: expect.any(String) })
        expect(await admin.bulkTrashAdminVideos("bad" as unknown as number[])).toEqual({ error: expect.any(String) })
        expect(await admin.bulkTrashAdminVideos(Array.from({ length: 101 }, (_, i) => i + 1))).toEqual({ error: expect.any(String) })

        // Bulk trash: readyA & readyB trashed (deduped), processing & alreadyTrashed skipped
        expect(await admin.bulkTrashAdminVideos([readyA.id, readyA.id, readyB.id, processing.id, alreadyTrashed.id])).toEqual({
            ok: true,
            done: 2,
            skipped: 2,
        })
        expect((await db.video.findUniqueOrThrow({ where: { id: readyA.id } })).trashedAt).not.toBeNull()
        expect((await db.video.findUniqueOrThrow({ where: { id: processing.id } })).trashedAt).toBeNull()

        // Bulk restore: readyA restored, processing (not in trash) skipped
        expect(await admin.bulkRestoreAdminVideos([readyA.id, processing.id])).toEqual({ ok: true, done: 1, skipped: 1 })
        expect((await db.video.findUniqueOrThrow({ where: { id: readyA.id } })).trashedAt).toBeNull()

        // Bulk permanent delete: readyB & alreadyTrashed purged, readyA (active) skipped
        expect(await admin.bulkPermanentlyDeleteAdminVideos([readyB.id, alreadyTrashed.id, readyA.id])).toEqual({
            ok: true,
            done: 2,
            skipped: 1,
        })
        expect(await db.video.findUnique({ where: { id: readyB.id } })).toBeNull()
        expect(await db.video.findUnique({ where: { id: alreadyTrashed.id } })).toBeNull()
        expect(await db.video.findUnique({ where: { id: readyA.id } })).not.toBeNull()
    })

    it("bulk updates user roles within the actor's ceiling and refuses SUPER_ADMIN handover", async () => {
        const { superAdmin, admin: staffAdmin, user } = await staff()
        const peerAdmin = await account("peer-admin", Role.ADMIN)
        const viewer = await account("bulk-viewer", Role.VIEWER)

        // Non-staff is refused
        signIn(user)
        expect(await admin.bulkUpdateUserRoles([viewer.id], Role.USER)).toEqual({ error: expect.any(String) })

        // Super admin handover is never allowed in bulk
        signIn(superAdmin)
        expect(await admin.bulkUpdateUserRoles([user.id], Role.SUPER_ADMIN)).toEqual({
            error: expect.stringMatching(/one person at a time/i),
        })
        expect(await admin.bulkUpdateUserRoles([], Role.USER)).toEqual({ error: expect.any(String) })
        expect(await admin.bulkUpdateUserRoles([user.id], "NOPE")).toEqual({ error: expect.any(String) })

        // Regular admin can change lower roles up to ADMIN, skipping self, peer admin, and super admin
        signIn(staffAdmin)
        expect(
            await admin.bulkUpdateUserRoles([user.id, viewer.id, staffAdmin.id, peerAdmin.id, superAdmin.id], Role.ADMIN),
        ).toEqual({ ok: true, done: 2, skipped: 3 })
        expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe(Role.ADMIN)
        expect((await db.user.findUniqueOrThrow({ where: { id: viewer.id } })).role).toBe(Role.ADMIN)
        expect((await db.user.findUniqueOrThrow({ where: { id: superAdmin.id } })).role).toBe(Role.SUPER_ADMIN)
    })
})
