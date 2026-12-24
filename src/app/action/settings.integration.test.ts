import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string } },
    ip: "198.51.100.50" as string | null,
}))
const mailer = vi.hoisted(() => ({ failWith: null as null | string }))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers(state.ip ? { "x-real-ip": state.ip } : {}),
    cookies: async () => ({ get: () => undefined }),
}))
vi.mock("nodemailer", () => {
    const createTransport = () => ({
        sendMail: async () => {
            if (mailer.failWith) throw new Error(mailer.failWith)
            return { messageId: "test" }
        },
        close: () => undefined,
    })
    return { default: { createTransport }, createTransport }
})
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("next/server", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/server")>()),
    connection: async () => undefined,
}))

type Db = typeof import("@/lib/db-client")["db"]

let testDb: { root: string; cleanup: () => void }
let db: Db
let setup: typeof import("@/app/action/setup")
let actions: typeof import("@/app/action/settings")
let placeholder: typeof import("@/app/action/placeholder")
let smtp: typeof import("@/lib/smtp")
let siteSettings: typeof import("@/lib/site-settings")

const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.from("VP8 data")])

const SMTP = {
    host: "smtp.example.test",
    port: 587,
    secure: false,
    user: "mailer@example.test",
    password: "saved-secret",
    fromName: "AevumFlow",
    from: "noreply@example.test",
    rejectUnauthorized: true,
}

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    setup = await import("@/app/action/setup")
    actions = await import("@/app/action/settings")
    placeholder = await import("@/app/action/placeholder")
    smtp = await import("@/lib/smtp")
    siteSettings = await import("@/lib/site-settings")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    vi.restoreAllMocks()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
})

afterEach(() => {
    vi.unstubAllEnvs()
})

async function signInAs(role: Role) {
    const user = await db.user.create({ data: { email: `${role.toLowerCase()}@example.test`, role } })
    state.session = { user: { id: user.id, email: user.email! } }
    return user
}

function adminInput(overrides: Partial<Parameters<typeof setup.createInitialAdmin>[0]> = {}) {
    return {
        email: " Owner@Example.test ",
        password: "password123",
        homeHoverPreview: "gif" as const,
        skipSmtp: true,
        smtp: SMTP,
        ...overrides,
    }
}

function thumbnailForm(bytes: Buffer = WEBP) {
    const form = new FormData()
    form.set("thumbnail", new File([new Uint8Array(bytes)], "thumb.webp", { type: "image/webp" }))
    return form
}

describe("createInitialAdmin", () => {
    it("validates the email, password and hover style", async () => {
        expect(await setup.createInitialAdmin(adminInput({ email: "nope" }))).toEqual({ error: "Enter a valid email" })
        expect(await setup.createInitialAdmin(adminInput({ password: "short" }))).toEqual({ error: "Password must be at least 8 characters" })
        expect(await setup.createInitialAdmin(adminInput({ homeHoverPreview: "spin" as never }))).toEqual({ error: "Choose a hover style" })
        expect(await db.user.count()).toBe(0)
    })

    it("creates exactly one super admin with a personal workspace and the chosen settings", async () => {
        expect(await setup.createInitialAdmin(adminInput())).toEqual({ ok: true })

        const admins = await db.user.findMany({ where: { role: Role.SUPER_ADMIN } })
        expect(admins).toHaveLength(1)
        expect(admins[0]).toMatchObject({ email: "owner@example.test", name: "owner" })
        expect(admins[0].emailVerified).not.toBeNull()
        expect(await db.workspaceMember.findMany({ where: { userId: admins[0].id } })).toEqual([expect.objectContaining({ role: WorkspaceRole.OWNER })])
        expect(await db.siteSettings.findUnique({ where: { id: 1 } })).toMatchObject({ homeHoverPreview: "gif", requireEmailVerification: false, smtpHost: null })
    })

    it("stores SMTP settings unless skipped", async () => {
        expect(await setup.createInitialAdmin(adminInput({ skipSmtp: false }))).toEqual({ ok: true })
        expect(await db.siteSettings.findUnique({ where: { id: 1 } })).toMatchObject({
            smtpHost: "smtp.example.test",
            smtpFrom: "noreply@example.test",
            smtpFromName: "AevumFlow",
            smtpUser: "mailer@example.test",
        })
    })

    it("rejects invalid SMTP settings without creating the admin", async () => {
        expect(await setup.createInitialAdmin(adminInput({ skipSmtp: false, smtp: { ...SMTP, host: "" } }))).toEqual({
            ok: false,
            error: "Set the SMTP host and a valid From address.",
        })
        expect(await db.user.count()).toBe(0)
    })

    it("closes setup once a super admin exists", async () => {
        await setup.createInitialAdmin(adminInput())
        expect(await setup.createInitialAdmin(adminInput({ email: "second@example.test" }))).toEqual({ error: "Setup is already complete" })
        expect(await setup.testSetupSmtp({ ...SMTP, to: "a@example.test" })).toEqual({ error: "Setup is already complete" })
        expect(await db.user.count({ where: { role: Role.SUPER_ADMIN } })).toBe(1)
    })

    it("checks the SMTP test recipient during setup", async () => {
        expect(await setup.testSetupSmtp({ ...SMTP, to: "not-an-email" })).toEqual({ error: "Enter a valid recipient email" })
        expect(await setup.testSetupSmtp({ ...SMTP, to: "a@example.test" })).toEqual({ ok: true })
    })

    it("limits setup SMTP tests per IP and never echoes connection details", async () => {
        state.ip = "198.51.100.60"
        mailer.failWith = "connect ECONNREFUSED 10.0.0.9:25"
        try {
            const generic = { error: "Could not send the test email. Check the SMTP settings and try again." }
            for (let i = 0; i < 5; i++) {
                expect(await setup.testSetupSmtp({ ...SMTP, to: "a@example.test" })).toEqual(generic)
            }
            expect(await setup.testSetupSmtp({ ...SMTP, to: "a@example.test" })).toEqual({
                error: "Too many requests from this network. Try again in 15 minutes.",
            })
        } finally {
            mailer.failWith = null
        }
    })
})

describe("site settings", () => {
    it("creates defaults on first read", async () => {
        expect(await siteSettings.getSiteSettings()).toEqual({
            requireEmailVerification: false,
            requireApiKeyForPublic: false,
            requireEmailChangeCode: true,
            requirePasswordChangeCode: true,
            homeHoverPreview: "zoom",
            encodeWorkerConcurrency: 1,
            thumbnailWorkerConcurrency: 1,
            maxUploadSizeMb: 100,
        })
        expect(await db.siteSettings.count()).toBe(1)
    })

    it("falls back to zoom for an unknown stored hover style", async () => {
        await db.siteSettings.create({ data: { id: 1, homeHoverPreview: "legacy" } })
        expect((await siteSettings.getSiteSettings()).homeHoverPreview).toBe("zoom")
    })

    it("only lets staff change settings", async () => {
        const input = {
            requireEmailVerification: true,
            requireApiKeyForPublic: true,
            requireEmailChangeCode: false,
            requirePasswordChangeCode: false,
            homeHoverPreview: "video" as const,
            encodeWorkerConcurrency: 3,
            thumbnailWorkerConcurrency: 4,
            maxUploadSizeMb: 500,
        }
        expect(await actions.updateSiteSettings(input)).toEqual({ error: expect.stringContaining("permission") })
        await signInAs(Role.USER)
        expect(await actions.updateSiteSettings(input)).toEqual({ error: expect.stringContaining("permission") })

        await signInAs(Role.ADMIN)
        expect(await actions.updateSiteSettings({ ...input, homeHoverPreview: "spin" as never })).toEqual({ error: "Choose a hover style" })
        expect(await actions.updateSiteSettings({ ...input, encodeWorkerConcurrency: 0 })).toEqual({ error: "Worker count must be between 1 and 64" })
        expect(await actions.updateSiteSettings({ ...input, thumbnailWorkerConcurrency: 65 })).toEqual({ error: "Worker count must be between 1 and 64" })
        expect(await actions.updateSiteSettings(input)).toEqual({ ok: true })
        expect(await siteSettings.getSiteSettings()).toEqual(input)
    })
})

describe("SMTP settings", () => {
    it("only lets the super admin save, toggle, or test SMTP settings", async () => {
        for (const role of [Role.USER, Role.ADMIN]) {
            await signInAs(role)
            expect(await actions.updateSmtpSettings(SMTP)).toEqual({ error: expect.stringContaining("permission") })
            expect(await actions.setSmtpEnabled(false)).toEqual({ error: expect.stringContaining("permission") })
            expect(await actions.sendSmtpTest({ ...SMTP, to: "a@example.test" })).toEqual({ error: expect.stringContaining("permission") })
        }
        expect(await db.siteSettings.findUnique({ where: { id: 1 } })).toBeNull()
    })

    it("reuses the saved password only for the same host and port", async () => {
        await signInAs(Role.SUPER_ADMIN)
        expect(await actions.updateSmtpSettings(SMTP)).toEqual({ ok: true })
        const passwordRequired = { ok: false, error: "Enter the SMTP password again when you change the host or port." }

        expect(await actions.sendSmtpTest({ ...SMTP, password: "", host: "attacker.example.test", to: "a@example.test" })).toEqual(passwordRequired)
        expect(await actions.sendSmtpTest({ ...SMTP, password: "", port: 2525, to: "a@example.test" })).toEqual(passwordRequired)
        expect(await actions.updateSmtpSettings({ ...SMTP, password: "", host: "attacker.example.test" })).toEqual(passwordRequired)
        expect((await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } })).smtpHost).toBe("smtp.example.test")

        expect(await actions.sendSmtpTest({ ...SMTP, password: "", host: " SMTP.example.test ", to: "a@example.test" })).toEqual({ ok: true })
        expect(await actions.updateSmtpSettings({ ...SMTP, password: "new-secret", host: "other.example.test" })).toEqual({ ok: true })
        expect(await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ smtpHost: "other.example.test", smtpPassword: "new-secret" })
    })

    it("keeps the saved password when the form leaves it blank, and never shows it", async () => {
        await signInAs(Role.SUPER_ADMIN)
        expect(await actions.updateSmtpSettings(SMTP)).toEqual({ ok: true })
        expect(await actions.updateSmtpSettings({ ...SMTP, password: "", fromName: "Renamed" })).toEqual({ ok: true })

        const row = await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } })
        expect(row.smtpPassword).toBe("saved-secret")
        expect(row.smtpFromName).toBe("Renamed")

        const view = await smtp.getSmtpAdminView()
        expect(view).toMatchObject({ host: "smtp.example.test", from: "noreply@example.test", fromName: "Renamed", passwordSet: true, enabled: true })
        expect(JSON.stringify(view)).not.toContain("saved-secret")
    })

    it("turns SMTP off without clearing the saved server, which stops mail and test emails", async () => {
        await signInAs(Role.SUPER_ADMIN)
        await actions.updateSmtpSettings(SMTP)
        expect(await smtp.mailDeliveryAvailable()).toBe(true)

        expect(await actions.setSmtpEnabled(false)).toEqual({ ok: true })
        const row = await db.siteSettings.findUniqueOrThrow({ where: { id: 1 } })
        expect(row.smtpHost).toBe("smtp.example.test")
        expect(row.smtpEnabled).toBe(false)
        expect(await smtp.mailDeliveryAvailable()).toBe(false)
        expect(await smtp.smtpConfigurationError()).toBe("Email delivery is turned off.")
        await expect(smtp.sendMail({ to: "a@example.test", subject: "s", text: "t", html: "h" })).rejects.toThrow("turned off")
        expect(await actions.sendSmtpTest({ ...SMTP, to: "a@example.test" })).toEqual({ error: "Turn SMTP on before sending a test email." })
        expect((await smtp.getSmtpAdminView()).enabled).toBe(false)

        await actions.setSmtpEnabled(true)
        expect(await smtp.mailDeliveryAvailable()).toBe(true)
    })

    it("validates the test email recipient", async () => {
        await signInAs(Role.SUPER_ADMIN)
        expect(await actions.sendSmtpTest({ ...SMTP, to: "bad" })).toEqual({ error: "Enter a valid recipient email" })
        expect(await actions.sendSmtpTest({ ...SMTP, to: "a@example.test" })).toEqual({ ok: true })
    })

    it("falls back to SMTP_* environment variables when nothing is saved", async () => {
        expect(await smtp.smtpConfigurationError()).toContain("not configured")
        vi.stubEnv("SMTP_HOST", "env.example.test")
        vi.stubEnv("SMTP_PORT", "465")
        vi.stubEnv("SMTP_FROM", "Env Sender <env@example.test>")
        const resolved = await smtp.resolveSmtpConfig()
        expect(resolved).toMatchObject({
            ok: true,
            settings: { host: "env.example.test", port: 465, secure: true, fromName: "Env Sender", fromAddress: "env@example.test" },
        })

        vi.stubEnv("SMTP_SECURE", "false")
        expect(await smtp.resolveSmtpConfig()).toMatchObject({ settings: { secure: false } })
    })
})

describe("savePlaceholderThumbnail", () => {
    const stored = () => join(testDb.root, "data", "placeholder", "thumbnail.webp")

    it("stores the thumbnail during setup without a signed-in user", async () => {
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm())).toEqual({ ok: true })
        expect(existsSync(stored())).toBe(true)
    })

    it("validates the uploaded file", async () => {
        expect(await placeholder.savePlaceholderThumbnail(new FormData())).toEqual({ error: "Missing thumbnail" })
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm(Buffer.alloc(0)))).toEqual({ error: "Thumbnail file is invalid" })
        vi.spyOn(console, "error").mockImplementationOnce(() => undefined)
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm(Buffer.from("not an image")))).toEqual({
            error: "Could not store the placeholder thumbnail",
        })
    })

    it("needs upload permission after setup", async () => {
        await setup.createInitialAdmin(adminInput())
        state.session = null
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm())).toEqual({ error: expect.stringContaining("permission") })
        await signInAs(Role.VIEWER)
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm())).toEqual({ error: expect.stringContaining("permission") })
        await signInAs(Role.USER)
        expect(await placeholder.savePlaceholderThumbnail(thumbnailForm())).toEqual({ ok: true })
    })
})
