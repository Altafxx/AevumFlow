import bcrypt from "bcrypt"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { generateTotpCode } from "@/lib/totp"

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client")["db"]
const sentCodes: string[] = []
let smtpEnabled = true

vi.mock("@/lib/smtp", () => ({
    mailDeliveryAvailable: async () => smtpEnabled,
    sendMail: async (msg: { text?: string }) => {
        const match = msg.text?.match(/\b(\d{6})\b/)
        if (match) sentCodes.push(match[1])
    },
}))

let twoFactor: typeof import("@/lib/two-factor")
let authOptions: typeof import("@/lib/auth-options")["authOptions"]

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    twoFactor = await import("@/lib/two-factor")
    authOptions = (await import("@/lib/auth-options")).authOptions
})

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    sentCodes.length = 0
    smtpEnabled = true
})

type Authorize = (creds: Record<string, string>) => Promise<unknown>
const getAuthorize = () =>
    (authOptions.providers.find((p) => p.id === "credentials") as unknown as { options: { authorize: Authorize } }).options.authorize

describe("two-factor authentication", () => {
    it("enables TOTP, enforces it on sign-in, and disables it with password", async () => {
        const hashedPassword = await bcrypt.hash("password123", 10)
        const user = await db.user.create({
            data: { email: "totp@example.test", username: "totp_user", hashedPassword, emailVerified: new Date() },
        })

        const setup = await twoFactor.beginTotpSetup(user.id)
        expect("ok" in setup && setup.ok).toBe(true)
        if (!("ok" in setup)) throw new Error(setup.error)

        expect(await twoFactor.confirmTotpSetup(user.id, "000000")).toHaveProperty("error")
        const validCode = generateTotpCode(setup.secret)
        expect(await twoFactor.confirmTotpSetup(user.id, validCode)).toEqual({ ok: true })

        const authorize = getAuthorize()
        await expect(authorize({ email: "totp@example.test", password: "password123" })).rejects.toThrow("TWO_FACTOR_REQUIRED:TOTP")
        await expect(
            authorize({ email: "totp@example.test", password: "password123", twoFactorCode: "000000", twoFactorMethod: "TOTP" }),
        ).rejects.toThrow("INVALID_TWO_FACTOR_CODE")

        const signedIn = await authorize({
            email: "totp@example.test",
            password: "password123",
            twoFactorCode: generateTotpCode(setup.secret),
            twoFactorMethod: "TOTP",
        })
        expect(signedIn).toBeTruthy()

        expect(await twoFactor.disableTotp(user.id, "wrong-password")).toHaveProperty("error")
        expect(await twoFactor.disableTotp(user.id, "password123")).toEqual({ ok: true })
        expect(await authorize({ email: "totp@example.test", password: "password123" })).toBeTruthy()
    })

    it("enables email 2FA, sends a 6-digit code on sign-in, and verifies it", async () => {
        const hashedPassword = await bcrypt.hash("password123", 10)
        const user = await db.user.create({
            data: { email: "email2fa@example.test", username: "email2fa_user", hashedPassword, emailVerified: new Date() },
        })

        smtpEnabled = false
        expect(await twoFactor.enableEmailTwoFactor(user.id)).toHaveProperty("error")

        smtpEnabled = true
        expect(await twoFactor.enableEmailTwoFactor(user.id)).toEqual({ ok: true })

        const authorize = getAuthorize()
        await expect(authorize({ email: "email2fa@example.test", password: "password123" })).rejects.toThrow("TWO_FACTOR_REQUIRED:EMAIL")
        expect(sentCodes).toHaveLength(1)

        await expect(
            authorize({ email: "email2fa@example.test", password: "password123", twoFactorCode: "999999", twoFactorMethod: "EMAIL" }),
        ).rejects.toThrow("INVALID_TWO_FACTOR_CODE")

        const signedIn = await authorize({
            email: "email2fa@example.test",
            password: "password123",
            twoFactorCode: sentCodes[0],
            twoFactorMethod: "EMAIL",
        })
        expect(signedIn).toBeTruthy()

        expect(await twoFactor.disableEmailTwoFactor(user.id, "password123")).toEqual({ ok: true })
    })
})
