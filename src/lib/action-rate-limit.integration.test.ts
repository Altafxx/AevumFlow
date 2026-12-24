import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let limiter: typeof import("@/lib/action-rate-limit")

const NOW = new Date("2026-12-24T12:00:00Z")
const at = (ms: number) => new Date(NOW.getTime() + ms)
const MINUTE = 60 * 1000

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    limiter = await import("@/lib/action-rate-limit")
}, 120_000)

afterAll(async () => {
    vi.restoreAllMocks()
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
})

describe("takeActionSlot", () => {
    it("allows the scope's limit per IP inside one window, then refuses and locks that IP", async () => {
        const limit = limiter.ACTION_LIMITS.setupSmtpTest
        for (let i = 0; i < limit; i++) {
            expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.5", at(i * 1000))).toBe(true)
        }
        expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.5", at(limit * 1000))).toBe(false)
        // While locked, further requests are refused without counting again.
        expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.5", at(5 * MINUTE))).toBe(false)
    })

    it("keeps separate buckets per IP and per scope", async () => {
        for (let i = 0; i < limiter.ACTION_LIMITS.setupSmtpTest; i++) {
            await limiter.takeActionSlot("setupSmtpTest", "203.0.113.5", NOW)
        }
        expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.5", NOW)).toBe(false)
        expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.6", NOW)).toBe(true)
        expect(await limiter.takeActionSlot("register", "203.0.113.5", NOW)).toBe(true)
    })

    it("reopens after the lock ends and starts a fresh window", async () => {
        for (let i = 0; i < limiter.ACTION_LIMITS.passwordReset; i++) {
            await limiter.takeActionSlot("passwordReset", "203.0.113.7", NOW)
        }
        expect(await limiter.takeActionSlot("passwordReset", "203.0.113.7", NOW)).toBe(false)
        expect(await limiter.takeActionSlot("passwordReset", "203.0.113.7", at(16 * MINUTE))).toBe(true)
    })

    it("counts requests with no known IP in one shared bucket", async () => {
        for (let i = 0; i < limiter.ACTION_LIMITS.resendVerification; i++) {
            expect(await limiter.takeActionSlot("resendVerification", null, NOW)).toBe(true)
        }
        expect(await limiter.takeActionSlot("resendVerification", null, NOW)).toBe(false)
        expect(await db.loginThrottle.findUnique({ where: { key: "action:resendVerification:ip:unknown" } })).not.toBeNull()
    })

    it("leaves sign-in throttle rows untouched", async () => {
        await limiter.takeActionSlot("register", "203.0.113.8", NOW)
        const keys = (await db.loginThrottle.findMany({ select: { key: true } })).map((row) => row.key)
        expect(keys).toEqual(["action:register:ip:203.0.113.8"])
    })

    it("honors RATE_LIMIT_* env overrides and falls back to defaults on invalid values", async () => {
        expect(limiter.actionLimitFor("register", { RATE_LIMIT_REGISTER: "50" })).toBe(50)
        expect(limiter.actionLimitFor("passwordReset", { RATE_LIMIT_PASSWORD_RESET: "0" })).toBe(10)
        expect(limiter.actionLimitFor("resendVerification", { RATE_LIMIT_RESEND_VERIFICATION: "-3" })).toBe(10)
        expect(limiter.actionLimitFor("setupSmtpTest", { RATE_LIMIT_SETUP_SMTP_TEST: "abc" })).toBe(5)

        const prev = process.env.RATE_LIMIT_SETUP_SMTP_TEST
        process.env.RATE_LIMIT_SETUP_SMTP_TEST = "2"
        try {
            expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.9", NOW)).toBe(true)
            expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.9", NOW)).toBe(true)
            expect(await limiter.takeActionSlot("setupSmtpTest", "203.0.113.9", NOW)).toBe(false)
        } finally {
            if (prev === undefined) delete process.env.RATE_LIMIT_SETUP_SMTP_TEST
            else process.env.RATE_LIMIT_SETUP_SMTP_TEST = prev
        }
    })
})
