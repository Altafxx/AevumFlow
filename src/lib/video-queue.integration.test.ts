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

function createMockValkey() {
    const lists = new Map<string, string[]>()
    const hashes = new Map<string, Map<string, string>>()
    const getList = (key: string) => {
        let list = lists.get(key)
        if (!list) {
            list = []
            lists.set(key, list)
        }
        return list
    }
    return {
        failNextRpush: false,
        async rpush(key: string, value: string) {
            if (this.failNextRpush) {
                this.failNextRpush = false
                throw new Error("Valkey restarting")
            }
            getList(key).push(value)
            return getList(key).length
        },
        async lrange(key: string, start: number, stop: number) {
            const list = getList(key)
            const end = stop < 0 ? list.length + stop + 1 : stop + 1
            return list.slice(start, end)
        },
        async lmove(src: string, dst: string, from: "LEFT" | "RIGHT", to: "LEFT" | "RIGHT") {
            const srcList = getList(src)
            if (srcList.length === 0) return null
            const item = from === "LEFT" ? srcList.shift()! : srcList.pop()!
            const dstList = getList(dst)
            if (to === "LEFT") dstList.unshift(item)
            else dstList.push(item)
            return item
        },
        async lrem(key: string, _count: number, value: string) {
            const list = getList(key)
            const idx = list.indexOf(value)
            if (idx === -1) return 0
            list.splice(idx, 1)
            return 1
        },
        async hset(key: string, field: string, value: string) {
            let map = hashes.get(key)
            if (!map) {
                map = new Map()
                hashes.set(key, map)
            }
            map.set(field, value)
            return 1
        },
        async hdel(key: string, field: string) {
            return hashes.get(key)?.delete(field) ? 1 : 0
        },
        async hvals(key: string) {
            return [...(hashes.get(key)?.values() ?? [])]
        },
        async quit() {
            return "OK"
        },
        disconnect() {},
    }
}

describe("video-queue (valkey backend)", () => {
    const g = globalThis as unknown as { valkeyClient?: unknown; valkeyUrl?: string }
    const origBackend = process.env.QUEUE_BACKEND
    const origUrl = process.env.VALKEY_URL

    const installMockValkey = () => {
        const mock = createMockValkey()
        process.env.QUEUE_BACKEND = "valkey"
        process.env.VALKEY_URL = "redis://mock:6379"
        g.valkeyClient = mock
        g.valkeyUrl = "redis://mock:6379"
        return mock
    }

    const restoreEnv = () => {
        g.valkeyClient = null
        g.valkeyUrl = undefined
        if (origBackend === undefined) delete process.env.QUEUE_BACKEND
        else process.env.QUEUE_BACKEND = origBackend
        if (origUrl === undefined) delete process.env.VALKEY_URL
        else process.env.VALKEY_URL = origUrl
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

            // Re-queues interrupted processing job on startup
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
