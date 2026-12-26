import { WorkspaceRole } from "@/lib/workspace-roles"
import { Permission, Role } from "@/lib/permission-map"
import { ROUTES } from "@/lib/routes"
import { compare } from "bcrypt"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

type Mail = { to: string; subject: string; text: string }

const state = vi.hoisted(() => ({
    session: null as null | { user: { id?: string; email?: string } },
    mail: [] as Mail[],
    failMail: false,
    ip: "198.51.100.1" as string | null,
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers(state.ip ? { "x-real-ip": state.ip } : {}),
    cookies: async () => ({ get: () => undefined }),
}))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
        throw new Error(`REDIRECT ${url}`)
    },
}))
vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    sendMail: async (message: Mail) => {
        if (state.failMail) throw new Error("smtp down")
        state.mail.push(message)
    },
}))

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let auth: typeof import("@/app/action/auth")
let reset: typeof import("@/app/action/password-reset")
let resetLib: typeof import("@/lib/password-reset")
let access: typeof import("@/lib/access")
let authOptions: typeof import("@/lib/auth-options")["authOptions"]

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    auth = await import("@/app/action/auth")
    reset = await import("@/app/action/password-reset")
    resetLib = await import("@/lib/password-reset")
    access = await import("@/lib/access")
    authOptions = (await import("@/lib/auth-options")).authOptions
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
    state.mail = []
    state.failMail = false
    state.ip = "198.51.100.1"
})

async function settings(data: { requireEmailVerification?: boolean; smtp?: boolean; smtpEnabled?: boolean }) {
    const smtp = data.smtp ? { smtpHost: "smtp.test", smtpPort: 2525, smtpFrom: "noreply@example.test" } : {}
    await db.siteSettings.upsert({
        where: { id: 1 },
        update: { requireEmailVerification: data.requireEmailVerification ?? false, smtpEnabled: data.smtpEnabled ?? true, ...smtp },
        create: { id: 1, requireEmailVerification: data.requireEmailVerification ?? false, smtpEnabled: data.smtpEnabled ?? true, ...smtp },
    })
}

function tokenFrom(mail: Mail | undefined) {
    const token = mail?.text.match(/token=([a-f0-9]{64})/)?.[1]
    if (!token) throw new Error("no token in mail")
    return token
}

async function redirectOf(action: () => Promise<unknown>) {
    try {
        await action()
    } catch (error) {
        return error instanceof Error ? error.message.replace(/^REDIRECT /, "") : null
    }
    return null
}

describe("registerUser without email verification", () => {
    it("creates a verified account with a personal workspace", async () => {
        expect(await auth.registerUser(" New@Example.test ", " New Person ", "password123")).toEqual({ status: "created" })

        const user = await db.user.findUniqueOrThrow({ where: { email: "new@example.test" } })
        expect(user.name).toBe("New Person")
        expect(user.emailVerified).not.toBeNull()
        expect(user.hashedPassword).not.toBe("password123")
        expect(await compare("password123", user.hashedPassword!)).toBe(true)

        const owned = await db.workspaceMember.findMany({ where: { userId: user.id } })
        expect(owned).toEqual([expect.objectContaining({ role: WorkspaceRole.OWNER })])
        expect(state.mail).toEqual([])
    })

    it("rejects a duplicate email and invalid input", async () => {
        await auth.registerUser("dup@example.test", "A", "pw")
        expect(await auth.registerUser("DUP@example.test", "B", "pw")).toEqual({ error: "Email already exists" })
        expect(await auth.registerUser("bad-email", "A", "pw")).toEqual({ error: "Enter a valid email" })
        expect(await auth.registerUser("ok@example.test", "", "pw")).toEqual({ error: "Enter a name" })
    })
})

describe("registerUser with email verification", () => {
    it("refuses to register when SMTP is not configured", async () => {
        await settings({ requireEmailVerification: true })
        const result = await auth.registerUser("v@example.test", "V", "pw")
        expect(result).toEqual({ error: expect.stringContaining("not configured") })
        expect(await db.user.count()).toBe(0)
    })

    it("refuses to register when SMTP is turned off", async () => {
        await settings({ requireEmailVerification: true, smtp: true, smtpEnabled: false })
        expect(await auth.registerUser("v@example.test", "V", "pw")).toEqual({ error: "Email delivery is turned off." })
    })

    it("creates an unverified account and emails a hashed one-time link", async () => {
        await settings({ requireEmailVerification: true, smtp: true })
        expect(await auth.registerUser("v@example.test", "V", "pw")).toEqual({ status: "pending", email: "v@example.test" })

        const user = await db.user.findUniqueOrThrow({ where: { email: "v@example.test" } })
        expect(user.emailVerified).toBeNull()
        expect(state.mail).toHaveLength(1)
        expect(state.mail[0].to).toBe("v@example.test")

        const raw = tokenFrom(state.mail[0])
        const stored = await db.verificationToken.findMany({ where: { identifier: "v@example.test" } })
        expect(stored).toHaveLength(1)
        expect(stored[0].token).not.toBe(raw)

        const form = new FormData()
        form.set("token", raw)
        expect(await redirectOf(() => auth.confirmEmailVerification(form))).toBe(ROUTES.verifyEmailStatus("verified"))
        expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerified).not.toBeNull()
        expect(await redirectOf(() => auth.confirmEmailVerification(form))).toBe(ROUTES.verifyEmailStatus("invalid"))
    })

    it("deletes the new account when the email cannot be sent", async () => {
        await settings({ requireEmailVerification: true, smtp: true })
        state.failMail = true
        expect(await auth.registerUser("v@example.test", "V", "pw")).toEqual({ error: expect.stringContaining("Could not send") })
        expect(await db.user.count()).toBe(0)
        expect(await db.verificationToken.count()).toBe(0)
    })

    it("throttles resends and rejects expired links", async () => {
        await settings({ requireEmailVerification: true, smtp: true })
        await auth.registerUser("v@example.test", "V", "pw")
        expect(await auth.resendVerificationEmail("v@example.test")).toEqual({ throttled: true })
        expect(await auth.resendVerificationEmail("nope")).toEqual({ error: "Enter a valid email" })
        expect(state.mail).toHaveLength(1)

        await db.verificationToken.updateMany({ data: { expires: new Date(Date.now() - 1000) } })
        const form = new FormData()
        form.set("token", tokenFrom(state.mail[0]))
        expect(await redirectOf(() => auth.confirmEmailVerification(form))).toBe(ROUTES.verifyEmailStatus("expired"))
    })

    it("lets an unverified email re-register to get a new link, but not a verified one", async () => {
        await settings({ requireEmailVerification: true, smtp: true })
        await auth.registerUser("v@example.test", "V", "pw")
        expect(await auth.registerUser("v@example.test", "V", "pw")).toEqual({ status: "pending", email: "v@example.test" })
        await db.user.update({ where: { email: "v@example.test" }, data: { emailVerified: new Date() } })
        expect(await auth.registerUser("v@example.test", "V", "pw")).toEqual({ error: "Email already exists" })
    })
})

describe("password reset", () => {
    async function account() {
        return db.user.create({ data: { email: "reset@example.test", name: "R", role: Role.USER, hashedPassword: "old" } })
    }

    it("is unavailable when SMTP is off or not configured", async () => {
        await account()
        expect(await reset.requestPasswordResetAction("reset@example.test")).toEqual({ error: "Email delivery is not available." })
        await settings({ smtp: true, smtpEnabled: false })
        expect(await resetLib.passwordResetAvailable()).toBe(false)
        expect(await reset.requestPasswordResetAction("reset@example.test")).toEqual({ error: "Email delivery is not available." })
    })

    it("does not reveal whether the email has an account", async () => {
        await settings({ smtp: true })
        expect(await reset.requestPasswordResetAction("nobody@example.test")).toEqual({ ok: true })
        expect(state.mail).toEqual([])
        expect(await db.verificationToken.count()).toBe(0)
    })

    it("emails a one-time link that resets the password once", async () => {
        await settings({ smtp: true })
        const user = await account()
        await db.accountChangeChallenge.create({
            data: { userId: user.id, purpose: "password", salt: "s", codeHash: "h", expires: new Date(Date.now() + 60_000) },
        })

        expect(await reset.requestPasswordResetAction("RESET@example.test")).toEqual({ ok: true })
        expect(state.mail).toHaveLength(1)
        const raw = tokenFrom(state.mail[0])
        expect(await resetLib.previewPasswordResetToken(raw)).toBe("valid")
        expect(await resetLib.previewPasswordResetToken("zz")).toBe("invalid")

        const future = new Date(Date.now() + 60_000)
        await db.userSession.createMany({
            data: [1, 2].map(() => ({ userId: user.id, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: future })),
        })

        expect(await reset.resetPasswordAction(raw, "newpassword", "different")).toEqual({ error: "Passwords do not match" })
        expect(await db.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(2)
        expect(await reset.resetPasswordAction(raw, "newpassword", "newpassword")).toEqual({ ok: true })

        const updated = await db.user.findUniqueOrThrow({ where: { id: user.id } })
        expect(await compare("newpassword", updated.hashedPassword!)).toBe(true)
        expect(await db.accountChangeChallenge.count({ where: { userId: user.id } })).toBe(0)
        expect(await db.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0)
        expect(await reset.resetPasswordAction(raw, "another123", "another123")).toEqual({ error: expect.stringContaining("invalid") })
    })

    it("throttles repeat requests within a minute", async () => {
        await settings({ smtp: true })
        await account()
        await reset.requestPasswordResetAction("reset@example.test")
        await reset.requestPasswordResetAction("reset@example.test")
        expect(state.mail).toHaveLength(1)
    })

    it("rejects expired links and email verification tokens", async () => {
        await settings({ smtp: true })
        await account()
        await reset.requestPasswordResetAction("reset@example.test")
        const raw = tokenFrom(state.mail[0])
        await db.verificationToken.updateMany({ data: { expires: new Date(Date.now() - 1000) } })
        expect(await resetLib.previewPasswordResetToken(raw)).toBe("expired")
        expect(await reset.resetPasswordAction(raw, "newpassword", "newpassword")).toEqual({ error: expect.stringContaining("expired") })

        await settings({ requireEmailVerification: true, smtp: true })
        await auth.registerUser("v@example.test", "V", "pw")
        const verifyToken = tokenFrom(state.mail.at(-1))
        expect(await resetLib.previewPasswordResetToken(verifyToken)).toBe("invalid")
    })

    it("removes the token when the email fails", async () => {
        await settings({ smtp: true })
        await account()
        state.failMail = true
        vi.spyOn(console, "error").mockImplementationOnce(() => undefined)
        expect(await reset.requestPasswordResetAction("reset@example.test")).toEqual({ ok: true })
        expect(await db.verificationToken.count()).toBe(0)
    })
})

describe("credentials sign-in", () => {
    type Authorize = (credentials: Record<string, string> | undefined) => Promise<unknown>

    function authorize(): Authorize {
        const provider = authOptions.providers.find((item) => item.id === "credentials") as unknown as { options: { authorize: Authorize } }
        return provider.options.authorize
    }

    async function account(verified: boolean) {
        await auth.registerUser("signin@example.test", "S", "password123")
        if (!verified) await db.user.update({ where: { email: "signin@example.test" }, data: { emailVerified: null } })
    }

    it("accepts the right password and rejects anything else", async () => {
        await account(true)
        await expect(authorize()(undefined)).rejects.toThrow("Invalid credentials")
        await expect(authorize()({ email: "signin@example.test", password: "wrong" })).rejects.toThrow("Invalid credentials")
        await expect(authorize()({ email: "missing@example.test", password: "password123" })).rejects.toThrow("Invalid credentials")
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toMatchObject({ email: "signin@example.test" })
    })

    it("locks an account for 15 minutes after 5 failed passwords, even for the right password", async () => {
        await account(true)
        for (let i = 0; i < 5; i++) {
            await expect(authorize()({ email: "signin@example.test", password: "wrong" })).rejects.toThrow("Invalid credentials")
        }
        await expect(authorize()({ email: "signin@example.test", password: "password123" })).rejects.toThrow("TOO_MANY_ATTEMPTS")
        const user = await db.user.findUniqueOrThrow({ where: { email: "signin@example.test" } })
        await expect(authorize()({ email: `@${user.username}`, password: "password123" })).rejects.toThrow("TOO_MANY_ATTEMPTS")

        await db.loginThrottle.update({ where: { key: `user:${user.id}` }, data: { lockedUntil: new Date(Date.now() - 1000) } })
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toBeTruthy()
        expect(await db.loginThrottle.count({ where: { key: `user:${user.id}` } })).toBe(0)
    })

    it("a successful sign-in resets the account counter", async () => {
        await account(true)
        for (let i = 0; i < 4; i++) {
            await expect(authorize()({ email: "signin@example.test", password: "wrong" })).rejects.toThrow("Invalid credentials")
        }
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toBeTruthy()
        await expect(authorize()({ email: "signin@example.test", password: "wrong" })).rejects.toThrow("Invalid credentials")
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toBeTruthy()
    })

    it("locks unknown identifiers the same way, so lockouts do not reveal which accounts exist", async () => {
        for (let i = 0; i < 5; i++) {
            await expect(authorize()({ email: "nobody@example.test", password: "guess" })).rejects.toThrow("Invalid credentials")
        }
        await expect(authorize()({ email: "NOBODY@example.test", password: "guess" })).rejects.toThrow("TOO_MANY_ATTEMPTS")
    })

    it("locks a client IP after 20 failures across different accounts", async () => {
        await account(true)
        const fromIp = (credentials: Record<string, string>) =>
            (authorize() as unknown as (c: Record<string, string>, req: unknown) => Promise<unknown>)(credentials, { headers: { "x-real-ip": "203.0.113.9" } })
        for (let i = 0; i < 20; i++) {
            await expect(fromIp({ email: `guess${i}@example.test`, password: "guess" })).rejects.toThrow("Invalid credentials")
        }
        await expect(fromIp({ email: "signin@example.test", password: "password123" })).rejects.toThrow("TOO_MANY_ATTEMPTS")
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toBeTruthy()
    })

    it("counts wrong TOTP codes toward the account lockout", async () => {
        await account(true)
        await db.user.update({ where: { email: "signin@example.test" }, data: { totpEnabled: true, totpSecret: "JBSWY3DPEHPK3PXP" } })
        for (let i = 0; i < 5; i++) {
            await expect(authorize()({ email: "signin@example.test", password: "password123", twoFactorCode: "000000", twoFactorMethod: "TOTP" }))
                .rejects.toThrow("INVALID_TWO_FACTOR_CODE")
        }
        await expect(authorize()({ email: "signin@example.test", password: "password123" })).rejects.toThrow("TOO_MANY_ATTEMPTS")
    })

    it("blocks unverified accounts only when verification is required", async () => {
        await account(false)
        expect(await authorize()({ email: "signin@example.test", password: "password123" })).toBeTruthy()
        await settings({ requireEmailVerification: true })
        await expect(authorize()({ email: "signin@example.test", password: "password123" })).rejects.toThrow("EMAIL_NOT_VERIFIED")
    })

    it("refreshes the role, name and email in the JWT from the database", async () => {
        const user = await db.user.create({ data: { email: "jwt@example.test", name: "Old", role: Role.USER } })
        await db.user.update({ where: { id: user.id }, data: { role: Role.ADMIN, name: "New" } })
        const jwt = authOptions.callbacks!.jwt! as unknown as (input: { token: Record<string, unknown>; user?: unknown }) => Promise<Record<string, unknown>>
        expect(await jwt({ token: { sub: user.id } })).toMatchObject({ role: Role.ADMIN, name: "New", email: "jwt@example.test" })
    })

    it("rejects the JWT of an account that no longer exists, so the session is cleared", async () => {
        const jwt = authOptions.callbacks!.jwt! as unknown as (input: { token: Record<string, unknown>; user?: unknown }) => Promise<Record<string, unknown>>
        await expect(jwt({ token: { sub: "deleted" } })).rejects.toThrow("SESSION_USER_NOT_FOUND")
        expect(await jwt({ token: {} })).toEqual({})
    })
})

describe("getActor", () => {
    it("resolves the session user and their current role", async () => {
        const user = await db.user.create({ data: { email: "actor@example.test", role: Role.ADMIN } })
        state.session = { user: { id: user.id, email: "actor@example.test" } }
        expect(await access.getActor()).toEqual({ id: user.id, role: Role.ADMIN })
        expect(await access.requirePermission(Permission.FOLDER_DELETE)).toMatchObject({ allowed: true })
    })

    it("treats a session whose user no longer exists as signed out, even when the email matches", async () => {
        await db.user.create({ data: { email: "actor@example.test", role: Role.USER } })
        state.session = { user: { id: "old-id", email: "actor@example.test" } }
        expect(await access.getActor()).toEqual({ id: null, role: null })
    })

    it("treats signed-out visitors as guests without permissions", async () => {
        expect(await access.getActor()).toEqual({ id: null, role: null })
        expect(await access.requirePermission(Permission.VIDEO_READ)).toMatchObject({ allowed: false })
        state.session = { user: { id: "ghost", email: "ghost@example.test" } }
        expect(await access.getActor()).toEqual({ id: null, role: null })
    })
})

describe("per-IP limits on sign-up, resend, and reset actions", () => {
    const tooMany = { error: "Too many requests from this network. Try again in 15 minutes." }

    it("refuses sign-ups from one IP after 20 attempts and leaves other IPs alone", async () => {
        state.ip = "198.51.100.30"
        for (let i = 0; i < 20; i++) {
            expect(await auth.registerUser(`bad${i}`, "Name", "password1")).not.toEqual(tooMany)
        }
        expect(await auth.registerUser("bad20", "Name", "password1")).toEqual(tooMany)
        state.ip = "198.51.100.31"
        expect(await auth.registerUser("bad21", "Name", "password1")).not.toEqual(tooMany)
    })

    it("refuses reset requests and verification resends after 10 attempts from one IP", async () => {
        state.ip = "198.51.100.32"
        for (let i = 0; i < 10; i++) {
            expect(await reset.requestPasswordResetAction(`r${i}@example.test`)).not.toEqual(tooMany)
            expect(await auth.resendVerificationEmail(`v${i}@example.test`)).not.toEqual(tooMany)
        }
        expect(await reset.requestPasswordResetAction("r10@example.test")).toEqual(tooMany)
        expect(await auth.resendVerificationEmail("v10@example.test")).toEqual(tooMany)
    })
})
