import { Role } from "@/lib/permission-map"
import { compare, hash } from "bcrypt"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

type Mail = { to: string; subject: string; text: string }

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string }; sessionId?: string },
    mail: [] as Mail[],
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers({ "x-real-ip": "10.9.9.9" }),
    cookies: async () => ({ get: () => undefined }),
}))
vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    sendMail: async (message: Mail) => {
        state.mail.push(message)
    },
}))

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let account: typeof import("@/app/action/account")
let lib: typeof import("@/lib/account-change")
let passwordHash: string

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    account = await import("@/app/action/account")
    lib = await import("@/lib/account-change")
    passwordHash = await hash("current-pass", 4)
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
    state.mail = []
})

async function mailSettings(input: { smtpEnabled?: boolean; emailCode?: boolean; passwordCode?: boolean } = {}) {
    const data = {
        smtpHost: "smtp.example.test",
        smtpFrom: "noreply@example.test",
        smtpEnabled: input.smtpEnabled ?? true,
        requireEmailChangeCode: input.emailCode ?? true,
        requirePasswordChangeCode: input.passwordCode ?? true,
    }
    await db.siteSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
}

async function signedIn(email = "me@example.test") {
    const user = await db.user.create({ data: { email, name: "Me", role: Role.USER, hashedPassword: passwordHash } })
    state.session = { user: { id: user.id, email } }
    return user
}

function lastCode() {
    const code = state.mail.at(-1)?.text.match(/\b(\d{6})\b/)?.[1]
    if (!code) throw new Error("no code in mail")
    return code
}

function wrongCode(code: string) {
    return code === "000000" ? "111111" : "000000"
}

async function openSessions(userId: string, count: number) {
    const expiresAt = new Date(Date.now() + 60_000)
    const ids: string[] = []
    for (let index = 0; index < count; index += 1) {
        ids.push((await db.userSession.create({ data: { userId, expiresAt }, select: { id: true } })).id)
    }
    return ids
}

async function activeSessionIds(userId: string) {
    const rows = await db.userSession.findMany({ where: { userId, revokedAt: null }, select: { id: true } })
    return rows.map((row) => row.id)
}

async function allowResend(userId: string) {
    await db.accountChangeChallenge.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - 120_000) } })
}

describe("sign-in email two-factor code", () => {
    async function twoFactorUser() {
        await mailSettings()
        return db.user.create({
            data: { email: "tfa@example.test", username: "tfa", name: "TFA", hashedPassword: passwordHash, role: Role.USER, emailTwoFactorEnabled: true },
        })
    }

    it("sends a code for the right password and shares the sign-in lockout for wrong ones", async () => {
        await twoFactorUser()
        expect(await account.sendLoginEmailTwoFactorCode("tfa@example.test", "current-pass")).toEqual({ ok: true })
        expect(state.mail).toHaveLength(1)

        for (let attempt = 0; attempt < 5; attempt += 1) {
            expect(await account.sendLoginEmailTwoFactorCode("tfa@example.test", "wrong-pass")).toEqual({ error: "Invalid credentials" })
        }
        expect(await account.sendLoginEmailTwoFactorCode("tfa@example.test", "current-pass")).toEqual({
            error: "Too many failed sign-ins. Try again in 15 minutes.",
        })
        expect(state.mail).toHaveLength(1)
    })

    it("refuses a banned account without sending a code", async () => {
        const user = await twoFactorUser()
        await db.user.update({ where: { id: user.id }, data: { bannedAt: new Date() } })
        expect(await account.sendLoginEmailTwoFactorCode("@tfa", "current-pass")).toEqual({ error: "This account has been banned" })
        expect(state.mail).toHaveLength(0)
    })
})

describe("account settings", () => {
    it("requires sign-in", async () => {
        expect(await account.saveAccountName("New")).toEqual({ error: "Sign in to change your account" })
        expect(await account.requestCurrentEmailCode()).toEqual({ error: "Sign in to change your account" })
        expect(await account.savePasswordWithCurrent("a", "b", "c")).toEqual({ error: "Sign in to change your account" })
        expect(await lib.getAccountSettings()).toBeNull()
    })

    it("renames the account and validates the name", async () => {
        await signedIn()
        expect(await account.saveAccountName("   ")).toMatchObject({ error: "Name must be 1 to 80 characters" })
        expect(await account.saveAccountName(" Renamed ")).toMatchObject({ ok: true, settings: { name: "Renamed" } })
    })

    it("reports code requirements only when mail can be delivered", async () => {
        await signedIn()
        expect(await lib.getAccountSettings()).toMatchObject({ emailCodeRequired: false, passwordCodeRequired: false, hasPassword: true })
        await mailSettings()
        expect(await lib.getAccountSettings()).toMatchObject({ emailCodeRequired: true, passwordCodeRequired: true, emailStep: "idle" })
        await mailSettings({ smtpEnabled: false })
        expect(await lib.getAccountSettings()).toMatchObject({ emailCodeRequired: false, passwordCodeRequired: false })
    })
})

describe("email change with codes", () => {
    it("confirms the current email, then the new one, then switches", async () => {
        await mailSettings()
        const me = await signedIn()

        expect(await account.requestNewEmailCode("next@example.test")).toMatchObject({ error: "Confirm the code sent to your current email first" })

        expect(await account.requestCurrentEmailCode()).toMatchObject({ ok: true, settings: { emailStep: "verify-current" } })
        expect(state.mail.at(-1)?.to).toBe("me@example.test")
        expect(await account.requestCurrentEmailCode()).toMatchObject({ error: expect.stringContaining("Wait a minute") })

        const current = lastCode()
        expect(await account.confirmCurrentEmailCode("12ab")).toMatchObject({ error: "Enter the 6-digit code" })
        expect(await account.confirmCurrentEmailCode(wrongCode(current))).toMatchObject({ error: "That code is not valid" })
        expect(await account.confirmCurrentEmailCode(current)).toMatchObject({ ok: true, settings: { emailStep: "enter-new" } })

        await db.user.create({ data: { email: "taken@example.test" } })
        expect(await account.requestNewEmailCode("taken@example.test")).toMatchObject({ error: "That email is already in use" })
        expect(await account.requestNewEmailCode("ME@example.test")).toMatchObject({ error: "That is already your email" })
        expect(await account.requestNewEmailCode("Next@Example.test")).toMatchObject({
            ok: true,
            settings: { emailStep: "verify-new", pendingEmail: "next@example.test" },
        })
        expect(state.mail.at(-1)?.to).toBe("next@example.test")

        expect(await account.confirmNewEmailCode(lastCode())).toMatchObject({ ok: true, settings: { email: "next@example.test", emailStep: "idle" } })
        const updated = await db.user.findUniqueOrThrow({ where: { id: me.id } })
        expect(updated.email).toBe("next@example.test")
        expect(updated.emailVerified).not.toBeNull()
        expect(await db.accountChangeChallenge.count({ where: { userId: me.id } })).toBe(0)
    })

    it("locks the code after 5 wrong attempts", async () => {
        await mailSettings()
        await signedIn()
        await account.requestCurrentEmailCode()
        const bad = wrongCode(lastCode())
        for (let i = 0; i < 4; i += 1) {
            expect(await account.confirmCurrentEmailCode(bad)).toMatchObject({ error: "That code is not valid" })
        }
        expect(await account.confirmCurrentEmailCode(bad)).toMatchObject({ error: "Too many attempts. Send a new code." })
        expect(await account.confirmCurrentEmailCode(bad)).toMatchObject({ error: "That code has expired. Send a new one." })
    })

    it("rejects an expired code", async () => {
        await mailSettings()
        const me = await signedIn()
        await account.requestCurrentEmailCode()
        const code = lastCode()
        await db.accountChangeChallenge.updateMany({ where: { userId: me.id }, data: { expires: new Date(Date.now() - 1000) } })
        expect(await account.confirmCurrentEmailCode(code)).toMatchObject({ error: "That code has expired. Send a new one." })
    })

    it("cancels or restarts the change", async () => {
        await mailSettings()
        const me = await signedIn()
        await account.requestCurrentEmailCode()
        await account.confirmCurrentEmailCode(lastCode())
        await account.requestNewEmailCode("next@example.test")

        expect(await account.changeNewEmailAddress()).toMatchObject({ ok: true, settings: { emailStep: "enter-new", pendingEmail: null } })
        expect(await account.abandonEmailChange()).toMatchObject({ ok: true, settings: { emailStep: "idle" } })
        expect(await db.accountChangeChallenge.count({ where: { userId: me.id } })).toBe(0)
    })

    it("blocks the code flow when codes are off, and the password flow when codes are on", async () => {
        await mailSettings({ emailCode: false })
        await signedIn()
        expect(await account.requestCurrentEmailCode()).toMatchObject({ error: "Email codes are turned off" })

        await mailSettings({ emailCode: true })
        expect(await account.saveEmailWithPassword("next@example.test", "current-pass")).toMatchObject({
            error: "Confirm the email codes before changing the email",
        })

        await mailSettings({ smtpEnabled: false })
        expect(await account.requestCurrentEmailCode()).toMatchObject({ error: "Email delivery is not configured" })
    })
})

describe("email change with the current password", () => {
    it("checks the password and that the email is free", async () => {
        const me = await signedIn()
        await db.user.create({ data: { email: "taken@example.test" } })

        expect(await account.saveEmailWithPassword("bad", "current-pass")).toMatchObject({ error: "Enter a valid email" })
        expect(await account.saveEmailWithPassword("next@example.test", "wrong")).toMatchObject({ error: "Current password is incorrect" })
        expect(await account.saveEmailWithPassword("taken@example.test", "current-pass")).toMatchObject({ error: "That email is already in use" })
        expect(await account.saveEmailWithPassword("next@example.test", "current-pass")).toMatchObject({ ok: true, settings: { email: "next@example.test" } })
        expect((await db.user.findUniqueOrThrow({ where: { id: me.id } })).email).toBe("next@example.test")
    })
})

describe("password change", () => {
    it("resets the password with an emailed code", async () => {
        await mailSettings()
        const me = await signedIn()

        expect(await account.savePasswordAfterCode("newpassword", "newpassword")).toMatchObject({ error: "Confirm the code sent to your email first" })
        expect(await account.requestPasswordCode()).toMatchObject({ ok: true, settings: { passwordStep: "verify-code" } })
        expect(await account.confirmPasswordCode(lastCode())).toMatchObject({ ok: true, settings: { passwordStep: "choose-password" } })
        const [current, other] = await openSessions(me.id, 2)
        state.session = { ...state.session!, sessionId: current }
        expect(await account.savePasswordAfterCode("newpassword", "other")).toMatchObject({ error: "Passwords do not match" })
        expect(await activeSessionIds(me.id)).toHaveLength(2)
        expect(await account.savePasswordAfterCode("newpassword", "newpassword")).toMatchObject({ ok: true, settings: { passwordStep: "idle" } })
        expect(await activeSessionIds(me.id)).toEqual([current])
        expect(await activeSessionIds(me.id)).not.toContain(other)

        const updated = await db.user.findUniqueOrThrow({ where: { id: me.id } })
        expect(await compare("newpassword", updated.hashedPassword!)).toBe(true)
        expect(await db.accountChangeChallenge.count({ where: { userId: me.id } })).toBe(0)
    })

    it("lets the user cancel a password reset and request a new code later", async () => {
        await mailSettings()
        const me = await signedIn()
        await account.requestPasswordCode()
        expect(await account.abandonPasswordReset()).toMatchObject({ ok: true, settings: { passwordStep: "idle" } })
        await allowResend(me.id)
        expect(await account.requestPasswordCode()).toMatchObject({ ok: true })
    })

    it("requires the email code instead of the current password when codes are on", async () => {
        await mailSettings()
        await signedIn()
        expect(await account.savePasswordWithCurrent("current-pass", "newpassword", "newpassword")).toMatchObject({
            error: "Confirm the email code before changing the password",
        })
    })

    it("changes the password with the current one when codes are off", async () => {
        await mailSettings({ passwordCode: false })
        const me = await signedIn()
        expect(await account.requestPasswordCode()).toMatchObject({ error: "Password codes are turned off" })
        expect(await account.savePasswordWithCurrent("wrong", "newpassword", "newpassword")).toMatchObject({ error: "Current password is incorrect" })
        expect(await account.savePasswordWithCurrent("current-pass", "short", "short")).toMatchObject({ error: "Password must be at least 8 characters" })
        const [current] = await openSessions(me.id, 3)
        state.session = { ...state.session!, sessionId: current }
        expect(await account.savePasswordWithCurrent("current-pass", "newpassword", "newpassword")).toMatchObject({ ok: true })
        expect(await compare("newpassword", (await db.user.findUniqueOrThrow({ where: { id: me.id } })).hashedPassword!)).toBe(true)
        expect(await activeSessionIds(me.id)).toEqual([current])
    })
})
