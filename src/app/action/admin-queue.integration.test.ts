import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { ProcessingJobStatus, ProcessingJobType } from "@/generated/prisma/enums"
import { Role } from "@/lib/permission-map"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { QUEUE_BACKENDS, selectQueueBackend } from "@/test-utils/mock-valkey"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
}))

vi.mock("next/headers", () => ({
    cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}))
vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
        throw new Error(`REDIRECT ${url}`)
    },
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let queue: typeof import("@/lib/video-queue")
let actions: typeof import("@/app/action/admin-queue")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }))
    db = (await import("@/lib/db-client")).db
    queue = await import("@/lib/video-queue")
    actions = await import("@/app/action/admin-queue")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    vi.restoreAllMocks()
    testDb.cleanup()
})

describe.each(QUEUE_BACKENDS)("retryVideoProcessing (%s backend)", (backend) => {
    let restore = () => {}
    beforeEach(async () => {
        await clearTables(db)
        state.session = null
        restore = selectQueueBackend(backend)
    })
    afterEach(() => restore())

    async function signInAs(id: string, role: Role) {
        const user = await db.user.create({ data: { id, email: `${id}@example.test`, name: id, role } })
        state.session = { user: { id: user.id, email: user.email ?? "" } }
        return user
    }

    /** Creates a video whose encode failed, with its upload still on disk unless `withUpload` is false. */
    async function failedVideo(key: string, withUpload = true) {
        const owner = await db.user.create({ data: { email: `${key}-owner@example.test` } })
        const ws = await db.workspace.create({ data: { name: "WS", ownerId: owner.id } })
        if (withUpload) {
            const dir = join(testDb.root, "data", "vod", ws.id, key)
            mkdirSync(dir, { recursive: true })
            writeFileSync(join(dir, "upload.mp4"), "fake")
        }
        const video = await db.video.create({
            data: {
                title: key,
                filename: `${key}.mp4`,
                path: `/video/${ws.id}/${key}.json/master.m3u8`,
                ownerId: owner.id,
                workspaceId: ws.id,
                isProcessing: false,
                isReady: false,
            },
        })
        await db.processingJob.createMany({
            data: [
                { videoId: video.id, type: ProcessingJobType.ENCODE, status: ProcessingJobStatus.FAILED, stage: "720p", attempts: 3 },
                { videoId: video.id, type: ProcessingJobType.THUMBNAIL, status: ProcessingJobStatus.COMPLETED, attempts: 1 },
            ],
        })
        return video
    }

    it("lets staff re-queue a failed video on the active backend", async () => {
        const video = await failedVideo("retry")
        await signInAs("user", Role.USER)
        expect(await actions.retryVideoProcessing(video.id)).toEqual({ error: "Permission denied" })

        for (const role of [Role.ADMIN, Role.SUPER_ADMIN]) {
            await db.processingJob.updateMany({ where: { videoId: video.id, type: ProcessingJobType.ENCODE }, data: { status: ProcessingJobStatus.FAILED } })
            await signInAs(`staff-${role}`, role)
            expect(await actions.retryVideoProcessing(video.id)).toEqual({ ok: true })
            expect(await db.video.findUniqueOrThrow({ where: { id: video.id } })).toMatchObject({ isProcessing: true, isReady: false })
            const jobs = await db.processingJob.findMany({ where: { videoId: video.id } })
            expect(jobs.map((job) => [job.status, job.attempts, job.stage])).toEqual([
                [ProcessingJobStatus.PENDING, 0, null],
                [ProcessingJobStatus.PENDING, 0, null],
            ])
            expect(await actions.retryVideoProcessing(video.id)).toEqual({ error: "This video is already processing" })

            const encode = await queue.claimNextJob(ProcessingJobType.ENCODE)
            const thumbnail = await queue.claimNextJob(ProcessingJobType.THUMBNAIL)
            expect([encode?.videoId, thumbnail?.videoId]).toEqual([video.id, video.id])
            await queue.completeJob(thumbnail!, ProcessingJobStatus.COMPLETED)
        }
    })

    it("re-runs only a failed thumbnail on a ready video and keeps it watchable", async () => {
        const video = await failedVideo("ready-thumb")
        await db.processingJob.updateMany({ where: { videoId: video.id, type: ProcessingJobType.ENCODE }, data: { status: ProcessingJobStatus.COMPLETED } })
        await db.processingJob.updateMany({ where: { videoId: video.id, type: ProcessingJobType.THUMBNAIL }, data: { status: ProcessingJobStatus.FAILED } })
        await db.video.update({ where: { id: video.id }, data: { isProcessing: false, isReady: true } })
        await signInAs("admin-ready", Role.ADMIN)

        expect(await actions.retryVideoProcessing(video.id)).toEqual({ ok: true })
        expect(await db.video.findUniqueOrThrow({ where: { id: video.id } })).toMatchObject({ isProcessing: false, isReady: true })
        const jobs = await db.processingJob.findMany({ where: { videoId: video.id } })
        expect(Object.fromEntries(jobs.map((job) => [job.type, job.status]))).toEqual({
            [ProcessingJobType.ENCODE]: ProcessingJobStatus.COMPLETED,
            [ProcessingJobType.THUMBNAIL]: ProcessingJobStatus.PENDING,
        })
        expect((await queue.claimNextJob(ProcessingJobType.ENCODE))).toBeNull()
        expect((await queue.claimNextJob(ProcessingJobType.THUMBNAIL))?.videoId).toBe(video.id)
        const audit = await db.auditLog.findFirstOrThrow({ where: { action: "admin.queue_retry" } })
        expect(audit).toMatchObject({ scope: "ADMIN", workspaceId: video.workspaceId, targetId: String(video.id), targetLabel: "ready-thumb" })
        expect(JSON.parse(audit.metadata!)).toEqual({ stages: [ProcessingJobType.THUMBNAIL] })
    })

    it("refuses videos with nothing failed, a missing upload, or in the trash", async () => {
        await signInAs("admin", Role.ADMIN)
        expect(await actions.retryVideoProcessing(9999)).toEqual({ error: "Video not found" })

        const fine = await failedVideo("fine")
        await db.processingJob.updateMany({ where: { videoId: fine.id }, data: { status: ProcessingJobStatus.COMPLETED } })
        expect(await actions.retryVideoProcessing(fine.id)).toEqual({ error: "This video has no failed processing to retry" })

        const gone = await failedVideo("gone", false)
        expect(await actions.retryVideoProcessing(gone.id)).toEqual({ error: expect.stringContaining("original upload is gone") })

        const trashed = await failedVideo("trashed")
        await db.video.update({ where: { id: trashed.id }, data: { trashedAt: new Date() } })
        expect(await actions.retryVideoProcessing(trashed.id)).toEqual({ error: "Video not found" })
        expect(await db.processingJob.count({ where: { status: ProcessingJobStatus.PENDING } })).toBe(0)
    })
})
