import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { installMockValkey as installValkeyMock, QUEUE_BACKENDS, selectQueueBackend } from "@/test-utils/mock-valkey"
import { JOB_LEASE_MS, MAX_JOB_ATTEMPTS } from "@/lib/worker-limits"
import { processingKey } from "@/lib/video-queue-keys"

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let queue: typeof import("@/lib/video-queue")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }))
    db = (await import("@/lib/db-client")).db
    queue = await import("@/lib/video-queue")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    vi.restoreAllMocks()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
})

async function createVideoWithUpload(name = "clip") {
    const owner = await db.user.create({ data: { email: `${name}@example.test` } })
    const ws = await db.workspace.create({ data: { name: "WS", ownerId: owner.id } })
    const fileId = `vid-${name}`
    const dir = join(testDb.root, "data", "vod", ws.id, fileId)
    mkdirSync(dir, { recursive: true })
    const uploadPath = join(dir, "upload.mp4")
    writeFileSync(uploadPath, "fake-mp4")
    const video = await db.video.create({
        data: {
            title: name,
            filename: `${name}.mp4`,
            path: `/video/${ws.id}/${fileId}.json/master.m3u8`,
            ownerId: owner.id,
            workspaceId: ws.id,
            isProcessing: true,
            isReady: false,
        },
    })
    return { video, uploadPath }
}

/** Backdates a job's heartbeat past the lease, as if its worker had stopped heartbeating. */
async function expireLease(jobId: number) {
    await db.processingJob.update({ where: { id: jobId }, data: { heartbeatAt: new Date(0) } })
}

describe("video-queue", () => {
    it("enqueues, claims, tracks stage, and removes the upload only after both workers finish", async () => {
        const { video, uploadPath } = await createVideoWithUpload("one")
        await queue.enqueueVideoJobs(video.id)

        const thumbJob = await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)
        const encodeJob = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(thumbJob?.videoId).toBe(video.id)
        expect(encodeJob?.videoId).toBe(video.id)
        // Second claim for the same type returns null
        expect(await queue.claimNextJob(queue.ProcessingJobType.ENCODE)).toBeNull()

        await queue.updateJobStage(thumbJob!.id, "Thumbnail")
        await queue.updateJobStage(encodeJob!.id, "720p")

        const activity = await queue.readVideoQueueActivity()
        expect(activity.running).toBe(true)
        expect(activity.currentId).toBe(video.id)
        expect(activity.stage).toContain("Thumbnail")
        expect(activity.stage).toContain("720p")

        // Encode finishes while thumbnail is still running: video becomes ready, upload stays for thumbnail
        await queue.completeJob(encodeJob!, queue.ProcessingJobStatus.COMPLETED)
        const afterEncode = await db.video.findUniqueOrThrow({ where: { id: video.id } })
        expect(afterEncode).toMatchObject({ isProcessing: false, isReady: true })
        expect(existsSync(uploadPath)).toBe(true)

        // Thumbnail finishes: now upload file is cleaned up
        await queue.completeJob(thumbJob!, queue.ProcessingJobStatus.COMPLETED)
        expect(existsSync(uploadPath)).toBe(false)
    })

    it("caches local storage bytes once encoding and thumbnailing have both finished, without the upload", async () => {
        const { video, uploadPath } = await createVideoWithUpload("bytes")
        writeFileSync(join(dirname(uploadPath), "720p.mp4"), Buffer.alloc(100))
        await queue.enqueueVideoJobs(video.id)
        const thumbJob = await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)
        const encodeJob = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)

        await queue.completeJob(encodeJob!, queue.ProcessingJobStatus.COMPLETED)
        expect((await db.video.findUniqueOrThrow({ where: { id: video.id } })).storageBytes).toBeNull()

        await queue.completeJob(thumbJob!, queue.ProcessingJobStatus.COMPLETED)
        const cached = await db.video.findUniqueOrThrow({ where: { id: video.id } })
        expect(cached.storageBytes).toBe(100)
        expect(() => JSON.stringify(cached)).not.toThrow()
    })

    it("re-queues interrupted RUNNING jobs on worker startup", async () => {
        const { video } = await createVideoWithUpload("stale")
        await queue.enqueueVideoJobs(video.id)
        const claimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(claimed).not.toBeNull()
        await expireLease(claimed!.id)

        const recovered = await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)
        expect(recovered).toBe(1)

        const reclaimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(reclaimed?.id).toBe(claimed?.id)
    })
})

describe("video-queue (valkey backend)", () => {
    let restoreEnv = () => {}
    const installMockValkey = () => {
        const installed = installValkeyMock()
        restoreEnv = installed.restore
        return installed.mock
    }

    it("enqueues, claims, tracks stage via Valkey, completes, and cleans up", async () => {
        installMockValkey()
        try {
            expect(queue.queueBackendName()).toBe("valkey")
            const { video, uploadPath } = await createVideoWithUpload("vk-one")
            await queue.enqueueVideoJobs(video.id)

            const thumbJob = await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)
            const encodeJob = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
            expect(thumbJob?.videoId).toBe(video.id)
            expect(encodeJob?.videoId).toBe(video.id)
            expect(await queue.claimNextJob(queue.ProcessingJobType.ENCODE)).toBeNull()

            await queue.updateJobStage(encodeJob!.id, "1080p", { videoId: video.id, type: queue.ProcessingJobType.ENCODE })
            const activity = await queue.readVideoQueueActivity()
            expect(activity.running).toBe(true)
            expect(activity.stage).toContain("1080p")

            await queue.completeJob(encodeJob!, queue.ProcessingJobStatus.COMPLETED)
            expect(existsSync(uploadPath)).toBe(true)
            await queue.completeJob(thumbJob!, queue.ProcessingJobStatus.COMPLETED)
            expect(existsSync(uploadPath)).toBe(false)
        } finally {
            restoreEnv()
        }
    })

    it("survives a transient Valkey rpush error and recovers via syncPendingJobsToValkey", async () => {
        const mock = installMockValkey()
        const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)
        try {
            const { video } = await createVideoWithUpload("vk-resilient")
            mock.failNextRpush = true
            await expect(queue.enqueueVideoJobs(video.id)).resolves.toBeUndefined()

            // THUMBNAIL rpush failed, so claiming directly returns null until sync runs
            expect(await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)).toBeNull()
            const synced = await queue.syncPendingJobsToValkey(queue.ProcessingJobType.THUMBNAIL)
            expect(synced).toBe(1)

            const claimed = await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)
            expect(claimed?.videoId).toBe(video.id)

            // Re-queues interrupted processing job once its lease lapses
            await expireLease(claimed!.id)
            const recovered = await queue.resetStaleRunningJobs(queue.ProcessingJobType.THUMBNAIL)
            expect(recovered).toBe(1)
            const reclaimed = await queue.claimNextJob(queue.ProcessingJobType.THUMBNAIL)
            expect(reclaimed?.id).toBe(claimed?.id)
        } finally {
            errSpy.mockRestore()
            restoreEnv()
        }
    })
})

describe.each(QUEUE_BACKENDS)("video-queue worker leases (%s backend)", (backend) => {
    let restore = () => {}
    beforeEach(() => {
        restore = selectQueueBackend(backend)
    })
    afterEach(() => restore())

    it("leaves a job alone while its worker keeps heartbeating", async () => {
        const { video } = await createVideoWithUpload(`beat-${backend}`)
        await queue.enqueueVideoJobs(video.id)
        const claimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        await queue.heartbeatJobs([claimed!.id])

        expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)).toBe(0)
        expect(await db.processingJob.findUniqueOrThrow({ where: { id: claimed!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.RUNNING,
            attempts: 1,
        })
        expect(await queue.claimNextJob(queue.ProcessingJobType.ENCODE)).toBeNull()
    })

    it("requeues a job whose heartbeat is older than the lease and hands it to the next claim", async () => {
        const { video } = await createVideoWithUpload(`lapse-${backend}`)
        await queue.enqueueVideoJobs(video.id)
        const claimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        await db.processingJob.update({
            where: { id: claimed!.id },
            data: { heartbeatAt: new Date(Date.now() - JOB_LEASE_MS - 1_000) },
        })

        expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)).toBe(1)
        expect((await queue.claimNextJob(queue.ProcessingJobType.ENCODE))?.id).toBe(claimed!.id)
    })

    it("immediately reclaims a restarting worker's own jobs without touching another replica's live jobs", async () => {
        const { video: v1 } = await createVideoWithUpload(`own-a-${backend}`)
        const { video: v2 } = await createVideoWithUpload(`own-b-${backend}`)
        await queue.enqueueVideoJobs(v1.id)
        await queue.enqueueVideoJobs(v2.id)

        const jobA = await queue.claimNextJob(queue.ProcessingJobType.ENCODE, "worker-a")
        const jobB = await queue.claimNextJob(queue.ProcessingJobType.ENCODE, "worker-b")
        expect(jobA).not.toBeNull()
        expect(jobB).not.toBeNull()

        // worker-a restarts with the same workerId: its own job is reclaimed immediately, worker-b's stays RUNNING.
        expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE, "worker-a")).toBe(1)
        expect(await db.processingJob.findUniqueOrThrow({ where: { id: jobA!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.PENDING,
            workerId: null,
        })
        expect(await db.processingJob.findUniqueOrThrow({ where: { id: jobB!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.RUNNING,
            workerId: "worker-b",
        })
        expect((await queue.claimNextJob(queue.ProcessingJobType.ENCODE, "worker-a"))?.id).toBe(jobA!.id)
    })
})

describe("video-queue Valkey cleanup", () => {
    it("drops a leftover Valkey entry for a finished job instead of requeueing it", async () => {
        const { mock, restore } = installValkeyMock()
        const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)
        try {
            const { video } = await createVideoWithUpload("vk-cleanup")
            await queue.enqueueVideoJobs(video.id)
            const job = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)

            // Valkey cleanup fails: the database completion must still land.
            mock.failNextLrem = true
            await expect(queue.completeJob(job!, queue.ProcessingJobStatus.COMPLETED)).resolves.toBeUndefined()
            expect(await db.processingJob.findUniqueOrThrow({ where: { id: job!.id } })).toMatchObject({
                status: queue.ProcessingJobStatus.COMPLETED,
            })
            expect(await mock.lrange(processingKey(queue.ProcessingJobType.ENCODE), 0, -1)).toEqual([String(job!.id)])

            // Recovery drops the leftover entry without requeueing the finished job.
            expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)).toBe(0)
            expect(await mock.lrange(processingKey(queue.ProcessingJobType.ENCODE), 0, -1)).toEqual([])
            expect(await queue.claimNextJob(queue.ProcessingJobType.ENCODE)).toBeNull()
        } finally {
            errSpy.mockRestore()
            restore()
        }
    })
})

describe.each(QUEUE_BACKENDS)("video-queue failure handling (%s backend)", (backend) => {
    let restore = () => {}
    beforeEach(() => {
        restore = selectQueueBackend(backend)
    })
    afterEach(() => restore())

    /** Writes renditions, a manifest, and a VideoVersion row as an encode attempt would. */
    async function writeEncodeOutputs(videoId: number, uploadPath: string, manifestPath: string) {
        const dir = join(uploadPath, "..")
        writeFileSync(join(dir, "720p.mp4"), "partial")
        writeFileSync(join(dir, "raw.mp4"), "raw")
        mkdirSync(join(manifestPath, ".."), { recursive: true })
        writeFileSync(manifestPath, "{}")
        await db.videoVersion.create({ data: { videoId, resolution: "720p", path: "/x/720p.mp4" } })
        return dir
    }

    it("re-queues an interrupted job below the attempt cap and fails it once the cap is reached", async () => {
        expect(queue.queueBackendName()).toBe(backend)
        const { video, uploadPath } = await createVideoWithUpload(`cap-${backend}`)
        const manifestPath = join(testDb.root, "data", "json", video.workspaceId, `vid-cap-${backend}.json`)
        await queue.enqueueVideoJobs(video.id)

        for (let attempt = 1; attempt < MAX_JOB_ATTEMPTS; attempt += 1) {
            const claimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
            expect(claimed?.videoId).toBe(video.id)
            await queue.updateJobStage(claimed!.id, "720p", { videoId: video.id, type: queue.ProcessingJobType.ENCODE })
            await expireLease(claimed!.id)
            expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)).toBe(1)
            expect(await db.processingJob.findUniqueOrThrow({ where: { id: claimed!.id } })).toMatchObject({
                status: queue.ProcessingJobStatus.PENDING,
                attempts: attempt,
            })
        }

        const last = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(last).not.toBeNull()
        await queue.updateJobStage(last!.id, "480p", { videoId: video.id, type: queue.ProcessingJobType.ENCODE })
        await expireLease(last!.id)
        const dir = await writeEncodeOutputs(video.id, uploadPath, manifestPath)

        expect(await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)).toBe(0)
        expect(await db.processingJob.findUniqueOrThrow({ where: { id: last!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.FAILED,
            stage: "480p",
            attempts: MAX_JOB_ATTEMPTS,
            error: expect.stringContaining(`${MAX_JOB_ATTEMPTS} attempts`),
        })
        expect(await db.video.findUniqueOrThrow({ where: { id: video.id } })).toMatchObject({ isProcessing: false, isReady: false })
        expect(await queue.claimNextJob(queue.ProcessingJobType.ENCODE)).toBeNull()
        expect((await queue.readVideoQueueActivity()).activeByVideoId.has(video.id)).toBe(false)
        expect(existsSync(uploadPath)).toBe(true)
        expect(existsSync(join(dir, "720p.mp4"))).toBe(false)
        expect(existsSync(join(dir, "raw.mp4"))).toBe(false)
        expect(existsSync(manifestPath)).toBe(false)
        expect(await db.videoVersion.count({ where: { videoId: video.id } })).toBe(0)
    })

    it("removes a failed encode's renditions and versions but keeps the upload, video row, and failed stage", async () => {
        const { video, uploadPath } = await createVideoWithUpload(`fail-${backend}`)
        const manifestPath = join(testDb.root, "data", "json", video.workspaceId, `vid-fail-${backend}.json`)
        await queue.enqueueVideoJobs(video.id)
        const job = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        await queue.updateJobStage(job!.id, "Preview", { videoId: video.id, type: queue.ProcessingJobType.ENCODE })
        const dir = await writeEncodeOutputs(video.id, uploadPath, manifestPath)

        await queue.completeJob(job!, queue.ProcessingJobStatus.FAILED, "process ran into a timeout (3600s)")

        expect(await db.processingJob.findUniqueOrThrow({ where: { id: job!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.FAILED,
            stage: "Preview",
        })
        expect(await db.video.findUniqueOrThrow({ where: { id: video.id } })).toMatchObject({ isProcessing: false, isReady: false })
        expect(existsSync(uploadPath)).toBe(true)
        expect(existsSync(join(dir, "720p.mp4"))).toBe(false)
        expect(existsSync(manifestPath)).toBe(false)
        expect(await db.videoVersion.count({ where: { videoId: video.id } })).toBe(0)
    })

    it("resets attempts when a video's jobs are enqueued again", async () => {
        const { video } = await createVideoWithUpload(`again-${backend}`)
        await queue.enqueueVideoJobs(video.id)
        const job = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        await queue.completeJob(job!, queue.ProcessingJobStatus.FAILED, "boom")

        await queue.enqueueVideoJobs(video.id)
        expect(await db.processingJob.findUniqueOrThrow({ where: { id: job!.id } })).toMatchObject({
            status: queue.ProcessingJobStatus.PENDING,
            attempts: 0,
            stage: null,
            error: null,
        })
        expect((await queue.claimNextJob(queue.ProcessingJobType.ENCODE))?.id).toBe(job!.id)
    })

    it("never hands the same pending job to two concurrent claimNextJob callers", async () => {
        const { video } = await createVideoWithUpload(`race-${backend}`)
        await queue.enqueueVideoJobs(video.id)

        const [first, second] = await Promise.all([
            queue.claimNextJob(queue.ProcessingJobType.ENCODE, "worker-a"),
            queue.claimNextJob(queue.ProcessingJobType.ENCODE, "worker-b"),
        ])

        const claimed = [first, second].filter((j): j is NonNullable<typeof j> => j !== null)
        expect(claimed).toHaveLength(1)
        expect(claimed[0].videoId).toBe(video.id)
    })

    it("keeps processing subsequent jobs after an earlier job fails", async () => {
        const { video: first } = await createVideoWithUpload(`fail-first-${backend}`)
        const { video: second } = await createVideoWithUpload(`ok-second-${backend}`)
        await queue.enqueueVideoJobs(first.id, [queue.ProcessingJobType.ENCODE])
        await queue.enqueueVideoJobs(second.id, [queue.ProcessingJobType.ENCODE])

        const job1 = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(job1?.videoId).toBe(first.id)
        await queue.completeJob(job1!, queue.ProcessingJobStatus.FAILED, "ffmpeg crashed")

        const job2 = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(job2?.videoId).toBe(second.id)
        await queue.completeJob(job2!, queue.ProcessingJobStatus.COMPLETED)

        expect((await db.video.findUniqueOrThrow({ where: { id: first.id } })).isReady).toBe(false)
        expect((await db.video.findUniqueOrThrow({ where: { id: second.id } })).isReady).toBe(true)
    })
})
