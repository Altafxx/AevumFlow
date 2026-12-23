import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createLogger } from "@/lib/logger"

describe("logger", () => {
    const originalLevel = process.env.LOG_LEVEL
    const originalFormat = process.env.LOG_FORMAT

    beforeEach(() => {
        process.env.LOG_LEVEL = "debug"
        process.env.LOG_FORMAT = "json"
    })

    afterEach(() => {
        if (originalLevel === undefined) delete process.env.LOG_LEVEL
        else process.env.LOG_LEVEL = originalLevel
        if (originalFormat === undefined) delete process.env.LOG_FORMAT
        else process.env.LOG_FORMAT = originalFormat
        vi.restoreAllMocks()
    })

    it("emits structured JSON logs to the matching console method", () => {
        const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {})
        const log = createLogger("video-access")

        log.info("access granted", { videoId: 42 })

        expect(infoSpy).toHaveBeenCalledTimes(1)
        const payload = JSON.parse(infoSpy.mock.calls[0]?.[0] as string)
        expect(payload).toMatchObject({
            level: "info",
            scope: "video-access",
            msg: "access granted",
            videoId: 42,
        })
        expect(typeof payload.time).toBe("string")
    })

    it("filters out messages below LOG_LEVEL", () => {
        process.env.LOG_LEVEL = "warn"
        const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {})
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
        const log = createLogger("app")

        log.info("ignored")
        log.warn("kept")

        expect(infoSpy).not.toHaveBeenCalled()
        expect(warnSpy).toHaveBeenCalledTimes(1)
    })

    it("redacts sensitive fields and serializes Error objects", () => {
        const errSpy = vi.spyOn(console, "error").mockImplementation(() => {})
        const log = createLogger("auth")

        log.error("login failed", {
            password: "super-secret-password",
            apiKey: "af_secret",
            err: new Error("boom"),
        })

        const payload = JSON.parse(errSpy.mock.calls[0]?.[0] as string)
        expect(payload.password).toBe("[REDACTED]")
        expect(payload.apiKey).toBe("[REDACTED]")
        expect(payload.err).toMatchObject({ name: "Error", message: "boom" })
    })

    it("supports child loggers with inherited scope and bindings", () => {
        const debugSpy = vi.spyOn(console, "debug").mockImplementation(() => {})
        const parent = createLogger("worker", { workerId: "w1" })
        const child = parent.child({ jobId: 9 }, "encode")

        child.debug("starting")

        const payload = JSON.parse(debugSpy.mock.calls[0]?.[0] as string)
        expect(payload).toMatchObject({
            level: "debug",
            scope: "worker:encode",
            workerId: "w1",
            jobId: 9,
            msg: "starting",
        })
    })
})
