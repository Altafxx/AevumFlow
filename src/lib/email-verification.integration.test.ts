import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const sendMailMock = vi.fn()
const smtpErrorMock = vi.fn()

vi.mock("@/lib/smtp", () => ({
    sendMail: (...args: unknown[]) => sendMailMock(...args),
    smtpConfigurationError: () => smtpErrorMock(),
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let verification: typeof import("@/lib/email-verification")

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    verification = await import("@/lib/email-verification")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    sendMailMock.mockReset().mockResolvedValue(undefined)
    smtpErrorMock.mockReset().mockResolvedValue(null)
})

describe("email-verification", () => {
    it("normalizes valid emails and rejects invalid ones", () => {
        expect(verification.normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com")
        expect(verification.normalizeEmail("not-an-email")).toBeNull()
    })

    it("issues a hashed token, enforces resend cooldown, and verifies the user once", async () => {
        const created = await db.user.create({ data: { email: "new@example.test", emailVerified: null } })

        const first = await verification.issueVerificationEmail("new@example.test")
        expect(first).toEqual({ sent: true, reason: "sent", userId: created.id })
        expect(sendMailMock).toHaveBeenCalledTimes(1)

        // Immediate resend is throttled
        const second = await verification.issueVerificationEmail("new@example.test")
        expect(second).toEqual({ sent: false, reason: "throttled" })

        // Extract raw token from emailed link
        const text: string = sendMailMock.mock.calls[0][0].text
        const match = text.match(/token=([a-f0-9]{64})/)
        expect(match).not.toBeNull()
        const rawToken = match![1]

        // Stored token is hashed, not raw
        const row = await db.verificationToken.findFirstOrThrow({ where: { identifier: "new@example.test" } })
        expect(row.token).not.toBe(rawToken)

        // Preview reports valid without consuming
        expect(await verification.previewVerificationToken(rawToken)).toBe("valid")

        // Consume succeeds and marks user verified
        expect(await verification.consumeVerificationToken(rawToken)).toBe("verified")
        const user = await db.user.findUniqueOrThrow({ where: { email: "new@example.test" } })
        expect(user.emailVerified).not.toBeNull()

        // Reusing the same token fails
        expect(await verification.consumeVerificationToken(rawToken)).toBe("invalid")
    })

    it("cleans up the token if SMTP delivery fails", async () => {
        await db.user.create({ data: { email: "fail@example.test", emailVerified: null } })
        sendMailMock.mockRejectedValueOnce(new Error("SMTP down"))

        await expect(verification.issueVerificationEmail("fail@example.test")).rejects.toThrow("SMTP down")
        expect(await db.verificationToken.count({ where: { identifier: "fail@example.test" } })).toBe(0)
    })
})
