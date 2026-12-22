import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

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

    it("re-queues interrupted RUNNING jobs on worker startup", async () => {
        const { video } = await createVideoWithUpload("stale")
        await queue.enqueueVideoJobs(video.id)
        const claimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(claimed).not.toBeNull()

        const recovered = await queue.resetStaleRunningJobs(queue.ProcessingJobType.ENCODE)
        expect(recovered).toBe(1)

        const reclaimed = await queue.claimNextJob(queue.ProcessingJobType.ENCODE)
        expect(reclaimed?.id).toBe(claimed?.id)
    })
})
