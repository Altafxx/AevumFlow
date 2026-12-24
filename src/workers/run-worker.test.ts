import { describe, expect, it, vi } from "vitest"
import { ProcessingJobType, type ClaimedJob } from "@/lib/video-queue"
import { claimAvailableJobs, drainActiveJobs } from "@/workers/run-worker"

function makeJob(id: number): ClaimedJob {
    return {
        id,
        videoId: id * 10,
        type: ProcessingJobType.ENCODE,
        video: { id: id * 10, publicId: `pub-${id}`, path: `/video/ws/v${id}.json/master.m3u8`, filename: `v${id}.mp4` },
    }
}

describe("claimAvailableJobs", () => {
    it("claims up to concurrency, passes workerId, and cleans up activeJobs after completion", async () => {
        const queued = [makeJob(1), makeJob(2), makeJob(3)]
        const activeJobs = new Map<number, Promise<void>>()
        const claim = vi.fn(async () => queued.shift() ?? null)
        const resolvers: Array<() => void> = []
        const execute = vi.fn(() => new Promise<void>((resolve) => { resolvers.push(resolve) }))
        const onRunnerError = vi.fn()

        await claimAvailableJobs({
            type: ProcessingJobType.ENCODE,
            workerId: "encode-1",
            concurrency: 2,
            isStopping: () => false,
            activeJobs,
            claim,
            execute,
            onRunnerError,
        })

        expect(claim).toHaveBeenCalledTimes(2)
        expect(claim).toHaveBeenCalledWith(ProcessingJobType.ENCODE, "encode-1")
        expect(activeJobs.size).toBe(2)

        const pending = [...activeJobs.values()]
        for (const resolve of resolvers) resolve()
        await Promise.all(pending)
        expect(activeJobs.size).toBe(0)
        expect(onRunnerError).not.toHaveBeenCalled()
    })

    it("isolates unexpected runner rejections and removes the failed job from activeJobs", async () => {
        const job = makeJob(7)
        const activeJobs = new Map<number, Promise<void>>()
        const boom = new Error("runner blew up")
        const onRunnerError = vi.fn()

        await claimAvailableJobs({
            type: ProcessingJobType.ENCODE,
            workerId: "encode-1",
            concurrency: 1,
            isStopping: () => false,
            activeJobs,
            claim: vi.fn().mockResolvedValueOnce(job).mockResolvedValue(null),
            execute: vi.fn().mockRejectedValue(boom),
            onRunnerError,
        })

        await Promise.all([...activeJobs.values()])
        expect(onRunnerError).toHaveBeenCalledWith(job, boom)
        expect(activeJobs.size).toBe(0)
    })
})

describe("drainActiveJobs", () => {
    it("keeps heartbeating active jobs until they finish and tolerates a heartbeat error", async () => {
        let finishJob!: () => void
        const activeJobs = new Map<number, Promise<void>>()
        const jobPromise = new Promise<void>((resolve) => {
            finishJob = () => {
                activeJobs.delete(42)
                resolve()
            }
        })
        activeJobs.set(42, jobPromise)

        let beats = 0
        const onHeartbeatError = vi.fn()
        const heartbeat = vi.fn(async (ids: number[]) => {
            expect(ids).toEqual([42])
            beats += 1
            if (beats === 1) throw new Error("transient db busy")
            if (beats >= 3) finishJob()
        })

        await drainActiveJobs(activeJobs, heartbeat, 10, onHeartbeatError)

        expect(beats).toBeGreaterThanOrEqual(3)
        expect(onHeartbeatError).toHaveBeenCalledTimes(1)
        expect(activeJobs.size).toBe(0)
    })
})
