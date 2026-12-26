import { createHash, randomBytes } from "node:crypto"
import { hash } from "bcrypt"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { FolderMemberRole } from "@/generated/prisma/enums"
import { FolderVisibility } from "@/lib/folder-visibility"
import { Role } from "@/lib/permission-map"
import { VideoVisibility } from "@/lib/video-visibility"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"

const state = vi.hoisted(() => ({
    session: null as null | { user: { id: string; email: string; name: string } },
    cookie: undefined as string | undefined,
    mailAvailable: false,
}))

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }))
vi.mock("@/lib/auth-options", () => ({ authOptions: {} }))
vi.mock("next/headers", () => ({
    headers: async () => new Headers({ "x-real-ip": "10.9.9.9" }),
    cookies: async () => ({
        get: (name: string) => (state.cookie ? { name, value: state.cookie } : undefined),
        set: (_name: string, value: string) => {
            state.cookie = value
        },
        delete: () => {
            state.cookie = undefined
        },
    }),
}))
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }))
vi.mock("next/server", async (importOriginal) => ({
    ...(await importOriginal<typeof import("next/server")>()),
    connection: async () => undefined,
}))
vi.mock("@/lib/smtp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/smtp")>()),
    mailDeliveryAvailable: async () => state.mailAvailable,
    smtpConfigurationError: async () => null,
    sendMail: vi.fn(async () => undefined),
    deliverMail: vi.fn(async () => undefined),
}))
vi.mock("@/lib/minio-client", () => ({
    minioClient: { removeObject: async () => undefined },
}))

type Db = typeof import("@/lib/db-client")["db"]
type TestUser = { id: string; email: string; workspaceId: string }

let testDb: { root: string; cleanup: () => void }
let db: Db
let passwordReset: typeof import("@/lib/password-reset")
let workspaceActions: typeof import("@/app/action/workspace-invites")
    & typeof import("@/app/action/workspace-members")
    & typeof import("@/app/action/workspace-settings")
let folders: typeof import("@/app/action/folder")
let videoTrash: typeof import("@/app/action/video-trash")
let videoEdit: typeof import("@/app/action/video-edit")
let adminContent: typeof import("@/app/action/admin-content")
let settings: typeof import("@/app/action/settings")
let auditReads: typeof import("@/app/action/audit-reads")
let workspaces: typeof import("@/lib/workspace")
let apiKeys: typeof import("@/app/action/api-key")
let adminUsers: typeof import("@/app/action/admin-users")
let setup: typeof import("@/app/action/setup")
let placeholder: typeof import("@/app/action/placeholder")
let verification: typeof import("@/lib/email-verification")
let authActions: typeof import("@/app/action/auth")
let account: typeof import("@/app/action/account")
let trash: typeof import("@/lib/trash")
let smtp: typeof import("@/lib/smtp")

beforeAll(async () => {
    testDb = createTestDatabase()
    vi.spyOn(process, "cwd").mockReturnValue(testDb.root)
    db = (await import("@/lib/db-client")).db
    account = await import("@/app/action/account")
    passwordReset = await import("@/lib/password-reset")
    workspaceActions = {
        ...(await import("@/app/action/workspace-invites")),
        ...(await import("@/app/action/workspace-members")),
        ...(await import("@/app/action/workspace-settings")),
    }
    folders = await import("@/app/action/folder")
    videoTrash = await import("@/app/action/video-trash")
    videoEdit = await import("@/app/action/video-edit")
    adminContent = await import("@/app/action/admin-content")
    settings = await import("@/app/action/settings")
    auditReads = await import("@/app/action/audit-reads")
    workspaces = await import("@/lib/workspace")
    apiKeys = await import("@/app/action/api-key")
    adminUsers = await import("@/app/action/admin-users")
    setup = await import("@/app/action/setup")
    placeholder = await import("@/app/action/placeholder")
    verification = await import("@/lib/email-verification")
    authActions = await import("@/app/action/auth")
    trash = await import("@/lib/trash")
    smtp = await import("@/lib/smtp")
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    vi.restoreAllMocks()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.session = null
    state.cookie = undefined
    state.mailAvailable = false
})

async function user(id: string, role: Role = Role.USER, hashedPassword?: string): Promise<TestUser> {
    const email = `${id}@example.test`
    await db.user.create({ data: { id, email, name: id, role, hashedPassword } })
    const workspaceId = await workspaces.createPersonalWorkspace(id)
    if (!workspaceId) throw new Error("workspace was not created")
    return { id, email, workspaceId }
}

function signIn(who: TestUser, workspaceId = who.workspaceId) {
    state.session = { user: { id: who.id, email: who.email, name: who.id } }
    state.cookie = workspaceId
}

async function events() {
    const rows = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })
    return rows.map((row) => ({ ...row, meta: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : {} }))
}

async function clip(owner: TestUser, title: string, extra: Record<string, unknown> = {}) {
    return db.video.create({
        data: {
            title,
            filename: `${title}.mp4`,
            path: `/video/${owner.workspaceId}/${title}.json/master.m3u8`,
            ownerId: owner.id,
            workspaceId: owner.workspaceId,
            isProcessing: false,
            ...extra,
        },
    })
}

describe("audit events", () => {
    it("records profile, privacy, two-step, password, and email changes without storing secrets", async () => {
        const me = await user("aud-me", Role.USER, await hash("current-pass", 4))
        await db.siteSettings.upsert({
            where: { id: 1 },
            update: { requireEmailChangeCode: false, requirePasswordChangeCode: false },
            create: { id: 1, requireEmailChangeCode: false, requirePasswordChangeCode: false },
        })
        signIn(me)

        expect(await account.saveAccountName("New Name")).toMatchObject({ ok: true })
        expect(await account.saveAccountPrivacy(true)).toMatchObject({ ok: true })
        expect(await account.savePasswordWithCurrent("wrong", "newpassword", "newpassword")).toMatchObject({ error: expect.any(String) })
        expect(await account.savePasswordWithCurrent("current-pass", "newpassword", "newpassword")).toMatchObject({ ok: true })
        expect(await account.saveEmailWithPassword("next@example.test", "newpassword")).toMatchObject({ ok: true })
        await db.user.update({ where: { id: me.id }, data: { emailTwoFactorEnabled: true } })
        expect(await account.turnOffEmailTwoFactor("newpassword")).toMatchObject({ ok: true })

        const rows = await events()
        expect(rows.map((row) => row.action)).toEqual([
            "profile.update",
            "profile.privacy_change",
            "profile.password_change",
            "profile.email_change",
            "profile.two_factor_change",
        ])
        expect(rows.every((row) => row.scope === "USER" && row.actorId === me.id)).toBe(true)
        expect(rows[0].meta).toEqual({ field: "name" })
        expect(rows[1].meta).toEqual({ isPrivate: true })
        expect(rows[4].meta).toEqual({ method: "email", enabled: false })
        const stored = JSON.stringify(rows)
        expect(stored).not.toContain("newpassword")
        expect(stored).not.toContain("current-pass")
    })

    it("records a completed password reset for the account owner", async () => {
        const me = await user("aud-reset")
        const raw = randomBytes(32).toString("hex")
        await db.verificationToken.create({
            data: {
                identifier: `password-reset:${me.id}`,
                token: createHash("sha256").update(raw).digest("hex"),
                expires: new Date(Date.now() + 60_000),
            },
        })
        expect(await passwordReset.resetPasswordWithToken(raw, "newpassword", "newpassword")).toEqual({ ok: true })
        expect(await passwordReset.resetPasswordWithToken(raw, "newpassword", "newpassword")).toMatchObject({ error: expect.any(String) })

        const rows = await events()
        expect(rows).toEqual([expect.objectContaining({ action: "auth.password_reset", actorId: me.id, scope: "USER" })])
    })

    it("records workspace rename, invites, member changes, leave, and delete in the workspace", async () => {
        const owner = await user("aud-owner")
        const member = await user("aud-member")
        const joiner = await user("aud-joiner")
        const ws = owner.workspaceId
        await db.workspaceMember.create({ data: { workspaceId: ws, userId: member.id, role: WorkspaceRole.MEMBER } })
        signIn(owner)

        expect(await workspaceActions.renameWorkspace("Studio")).toMatchObject({ ok: true })
        const link = await workspaceActions.createWorkspaceInvite({ role: WorkspaceRole.VIEWER })
        if (!("ok" in link)) throw new Error("invite failed")
        const emailInvite = await workspaceActions.createWorkspaceInvite({ role: WorkspaceRole.MEMBER, email: "guest@example.test" })
        if (!("ok" in emailInvite)) throw new Error("invite failed")
        expect(await workspaceActions.revokeWorkspaceInvite(emailInvite.id)).toMatchObject({ ok: true })
        expect(await workspaceActions.changeWorkspaceMemberRole(member.id, WorkspaceRole.ADMIN)).toMatchObject({ ok: true })

        signIn(joiner)
        const token = new URL(link.link).pathname.split("/").at(-1)!
        expect(await workspaceActions.acceptWorkspaceInvite(token)).toMatchObject({ ok: true })
        expect(await workspaceActions.acceptWorkspaceInvite(token)).toMatchObject({ ok: true })
        expect(await workspaceActions.leaveWorkspace()).toMatchObject({ ok: true })

        signIn(owner)
        expect(await workspaceActions.removeWorkspaceMember(member.id)).toMatchObject({ ok: true })

        const rows = await events()
        expect(rows.map((row) => [row.action, row.actorId])).toEqual([
            ["workspace.update", owner.id],
            ["workspace.invite_create", owner.id],
            ["workspace.invite_create", owner.id],
            ["workspace.invite_revoke", owner.id],
            ["workspace.member_role", owner.id],
            ["workspace.invite_accept", joiner.id],
            ["workspace.member_leave", joiner.id],
            ["workspace.member_remove", owner.id],
        ])
        expect(rows.every((row) => row.scope === "WORKSPACE" && row.workspaceId === ws)).toBe(true)
        expect(rows[0]).toMatchObject({ targetLabel: "Studio", meta: { from: "aud-owner's workspace" } })
        expect(rows[2]).toMatchObject({ targetLabel: "guest@example.test", meta: { role: WorkspaceRole.MEMBER } })
        expect(rows[4]).toMatchObject({ targetId: member.id, meta: { role: WorkspaceRole.ADMIN, from: WorkspaceRole.MEMBER } })
        expect(JSON.stringify(rows)).not.toContain(token)

        expect(await workspaceActions.deleteWorkspace("Studio")).toMatchObject({ ok: true })
        const deleted = (await events()).at(-1)!
        expect(deleted).toMatchObject({ action: "workspace.delete", workspaceId: null, targetId: ws, targetLabel: "Studio", actorId: owner.id })
    })

    it("records folder create, privacy, members, and delete, and hides folder names from workspace admins without access", async () => {
        const owner = await user("aud-fowner")
        const admin = await user("aud-fadmin")
        const member = await user("aud-fmember")
        const ws = owner.workspaceId
        await db.workspaceMember.createMany({
            data: [
                { workspaceId: ws, userId: admin.id, role: WorkspaceRole.ADMIN },
                { workspaceId: ws, userId: member.id, role: WorkspaceRole.MEMBER },
            ],
        })
        signIn(owner)

        const created = await folders.createFolder("Secret plans", FolderVisibility.PRIVATE)
        if (!("folder" in created) || !created.folder) throw new Error("folder failed")
        const folderId = created.folder.id
        expect(await folders.updateFolderVisibility(folderId, FolderVisibility.INVITATION)).toMatchObject({ ok: true })
        expect(await folders.addFolderMember(folderId, member.id)).toMatchObject({ ok: true })
        expect(await folders.setFolderMemberRole(folderId, member.id, FolderMemberRole.ADMIN)).toMatchObject({ ok: true })
        expect(await folders.removeFolderMember(folderId, member.id)).toMatchObject({ ok: true })

        const rows = await events()
        expect(rows.map((row) => row.action)).toEqual([
            "folder.create",
            "folder.access_update",
            "folder.member_add",
            "folder.member_role",
            "folder.member_remove",
        ])
        expect(rows[1].meta).toEqual({ visibility: FolderVisibility.INVITATION, from: FolderVisibility.PRIVATE })
        expect(rows[3]).toMatchObject({ targetId: member.id, meta: { folderId, folderName: "Secret plans", role: FolderMemberRole.ADMIN } })

        signIn(admin, ws)
        const adminView = await auditReads.fetchWorkspaceAuditLogs()
        if ("error" in adminView) throw new Error(adminView.error)
        expect(adminView.rows).toHaveLength(5)
        expect(JSON.stringify(adminView.rows)).not.toContain("Secret plans")
        expect(adminView.rows.every((row) => row.folderName === null)).toBe(true)

        signIn(owner)
        const ownerView = await auditReads.fetchWorkspaceAuditLogs()
        if ("error" in ownerView) throw new Error(ownerView.error)
        expect(ownerView.rows.find((row) => row.action === "folder.member_role")).toMatchObject({ folderName: "Secret plans" })
        expect(ownerView.rows.find((row) => row.action === "folder.create")).toMatchObject({ targetName: "Secret plans" })

        expect(await folders.deleteFolder(folderId)).toMatchObject({ message: expect.any(String) })
        expect((await events()).at(-1)).toMatchObject({ action: "folder.delete", targetLabel: "Secret plans", workspaceId: ws })
    })

    it("records users editing, trashing, restoring, and deleting their own videos", async () => {
        const owner = await user("aud-vowner")
        const video = await clip(owner, "Holiday")
        signIn(owner)

        expect(await videoEdit.updateVideoDetails(video.id, "Holiday 2026", "", "")).toMatchObject({ message: expect.any(String) })
        expect(await videoEdit.updateVideoPermissions(video.id, VideoVisibility.PUBLIC)).toMatchObject({ message: expect.any(String) })
        expect(await videoTrash.deleteVideo(video.id)).toMatchObject({ message: expect.any(String) })
        expect(await videoTrash.restoreVideo(video.id)).toMatchObject({ message: expect.any(String) })
        expect(await videoTrash.deleteVideo(video.id)).toMatchObject({ message: expect.any(String) })
        expect(await videoTrash.permanentlyDeleteVideo(video.id)).toMatchObject({ message: expect.any(String) })

        const rows = await events()
        expect(rows.map((row) => row.action)).toEqual([
            "video.update",
            "video.visibility_change",
            "video.trash",
            "video.restore",
            "video.trash",
            "video.purge",
        ])
        expect(rows.every((row) => row.workspaceId === owner.workspaceId && row.targetId === String(video.id))).toBe(true)
        expect(rows[1].meta).toEqual({ visibility: VideoVisibility.PUBLIC, from: VideoVisibility.WORKSPACE, allowedUsers: 0 })
        expect(rows.at(-1)).toMatchObject({ targetLabel: "Holiday 2026" })

        const view = await auditReads.fetchWorkspaceAuditLogs()
        if ("error" in view) throw new Error(view.error)
        expect(view.rows[0]).toMatchObject({ action: "video.purge", targetName: "Holiday 2026" })
    })

    it("records super admin video and folder edits against the owning workspace", async () => {
        const superAdmin = await user("aud-super", Role.SUPER_ADMIN)
        const owner = await user("aud-cowner")
        const video = await clip(owner, "Clip")
        const folder = await db.folder.create({
            data: { name: "Old name", path: `/${owner.workspaceId}/f`, workspaceId: owner.workspaceId, ownerId: owner.id },
        })
        signIn(superAdmin)

        expect(await adminContent.updateAdminVideo(video.id, "Clip v2", "", VideoVisibility.PRIVATE)).toEqual({ ok: true })
        expect(await adminContent.updateAdminFolder(folder.id, "New name")).toEqual({ ok: true })
        expect(await adminContent.deleteAdminVideo(video.id)).toEqual({ ok: true })
        expect(await adminContent.restoreAdminVideo(video.id)).toEqual({ ok: true })
        expect(await adminContent.deleteAdminVideo(video.id)).toEqual({ ok: true })
        expect(await adminContent.permanentlyDeleteAdminVideo(video.id)).toEqual({ ok: true })
        expect(await adminContent.deleteAdminFolder(folder.id)).toEqual({ ok: true })

        const rows = await events()
        expect(rows.map((row) => row.action)).toEqual([
            "admin.video_update",
            "admin.folder_rename",
            "admin.video_trash",
            "admin.video_restore",
            "admin.video_trash",
            "admin.video_purge",
            "admin.folder_delete",
        ])
        expect(rows.every((row) => row.scope === "ADMIN" && row.actorId === superAdmin.id && row.workspaceId === owner.workspaceId)).toBe(true)
        expect(rows[0]).toMatchObject({ targetLabel: "Clip v2", meta: { visibility: VideoVisibility.PRIVATE, from: VideoVisibility.WORKSPACE } })
        expect(rows[1]).toMatchObject({ targetLabel: "New name", meta: { from: "Old name" } })
        expect(rows[6]).toMatchObject({ targetLabel: "New name", meta: { releasedVideos: 0 } })

        signIn(owner)
        const ownerView = await auditReads.fetchWorkspaceAuditLogs()
        if ("error" in ownerView) throw new Error(ownerView.error)
        expect(ownerView.rows).toHaveLength(7)
    })

    it("records only changed site settings and SMTP changes without the SMTP password", async () => {
        const superAdmin = await user("aud-ssuper", Role.SUPER_ADMIN)
        signIn(superAdmin)
        const input = {
            requireEmailVerification: false,
            requireApiKeyForPublic: false,
            requireEmailChangeCode: true,
            requirePasswordChangeCode: true,
            homeHoverPreview: "gif" as const,
            maxUploadSizeMb: 100,
        }
        expect(await settings.updateSiteSettings(input)).toEqual({ ok: true })
        expect(await settings.updateSiteSettings(input)).toEqual({ ok: true })
        expect(await settings.updateSiteSettings({ ...input, maxUploadSizeMb: 500 })).toEqual({ ok: true })
        expect(
            await settings.updateSmtpSettings({
                host: "smtp.example.test",
                port: 587,
                secure: false,
                user: "mailer@example.test",
                password: "very-secret-pass",
                fromName: "AevumFlow",
                from: "noreply@example.test",
                rejectUnauthorized: true,
            }),
        ).toEqual({ ok: true })
        expect(await settings.setSmtpEnabled(false)).toEqual({ ok: true })

        const rows = await events()
        const settingsRows = rows.filter((row) => row.action === "admin.settings_update")
        expect(settingsRows.at(-1)!.meta).toEqual({ changed: ["maxUploadSizeMb"], values: { maxUploadSizeMb: 500 } })
        expect(settingsRows).toHaveLength(2)
        expect(rows.find((row) => row.action === "admin.smtp_update")!.meta).toMatchObject({ host: "smtp.example.test", port: 587 })
        expect(rows.at(-1)).toMatchObject({ action: "admin.smtp_toggle", meta: { enabled: false } })
        expect(JSON.stringify(rows)).not.toContain("very-secret-pass")
    })

    it("records personal and workspace API key create, edit, and revoke without the secret", async () => {
        const owner = await user("aud-keys")
        signIn(owner)
        const personal = await apiKeys.createApiKey("Laptop")
        if (!("apiKey" in personal) || !personal.apiKey) throw new Error("key was not created")
        expect(await apiKeys.updateApiKey(personal.apiKey.id, "Laptop", { disableExpiry: true, allowedOrigin: "https://example.test" })).toMatchObject({ name: "Laptop" })
        expect(await apiKeys.revokeApiKey(personal.apiKey.id)).not.toHaveProperty("error")
        const shared = await apiKeys.createWorkspaceApiKey("Website")
        if (!("apiKey" in shared) || !shared.apiKey) throw new Error("workspace key was not created")
        expect(await apiKeys.updateWorkspaceApiKey(shared.apiKey.id, "Website", { disableExpiry: true })).toMatchObject({ name: "Website" })
        expect(await apiKeys.revokeWorkspaceApiKey(shared.apiKey.id)).not.toHaveProperty("error")

        const rows = await events()
        expect(rows.map((row) => [row.action, row.scope, row.workspaceId, row.targetLabel])).toEqual([
            ["api_key.create", "USER", null, "Laptop"],
            ["api_key.update", "USER", null, "Laptop"],
            ["api_key.revoke", "USER", null, "Laptop"],
            ["workspace.api_key_create", "WORKSPACE", owner.workspaceId, "Website"],
            ["workspace.api_key_update", "WORKSPACE", owner.workspaceId, "Website"],
            ["workspace.api_key_revoke", "WORKSPACE", owner.workspaceId, "Website"],
        ])
        expect(rows[1].meta).toEqual({ expiresAt: null, allowedOrigin: "https://example.test" })
        expect(JSON.stringify(rows)).not.toContain(personal.secret)
        expect(JSON.stringify(rows)).not.toContain(shared.secret)
    })

    it("records super admin account edits and disabled API keys", async () => {
        const superAdmin = await user("aud-kadmin", Role.SUPER_ADMIN)
        const member = await user("aud-kmember")
        signIn(member)
        const created = await apiKeys.createWorkspaceApiKey("Shared")
        if (!("apiKey" in created) || !created.apiKey) throw new Error("key was not created")
        await db.auditLog.deleteMany()

        signIn(superAdmin)
        expect(
            await adminUsers.updateUserProfile(member.id, { firstName: "Renamed", lastName: "Person", email: member.email }),
        ).toMatchObject({ ok: true })
        expect(await adminUsers.disableApiKey(created.apiKey.id)).toMatchObject({ ok: true })

        const rows = await events()
        expect(rows[0]).toMatchObject({ action: "admin.user_profile_update", scope: "ADMIN", targetId: member.id, meta: { fields: ["name"] } })
        expect(rows[1]).toMatchObject({
            action: "admin.api_key_disable",
            scope: "ADMIN",
            workspaceId: member.workspaceId,
            targetLabel: "Shared",
            meta: { owner: null },
        })
    })

    it("records workspace creation, email verification, first-run setup, and the placeholder thumbnail", async () => {
        const id = "aud-setup"
        const result = await setup.createInitialAdmin({
            email: `${id}@example.test`,
            password: "setup-password-1",
            homeHoverPreview: "gif",
            skipSmtp: true,
            smtp: { host: "", port: 587, secure: false, user: "", password: "", fromName: "", from: "", rejectUnauthorized: true },
        })
        expect(result).toMatchObject({ ok: true })
        const admin = await db.user.findUniqueOrThrow({ where: { email: `${id}@example.test` } })

        const fresh = await db.user.create({ data: { id: "aud-fresh", email: "aud-fresh@example.test", name: "Fresh" } })
        const workspaceId = await workspaces.createPersonalWorkspace(fresh.id, "registration")
        const raw = randomBytes(32).toString("hex")
        await db.verificationToken.create({
            data: {
                identifier: fresh.email!,
                token: createHash("sha256").update(raw).digest("hex"),
                expires: new Date(Date.now() + 60_000),
            },
        })
        expect(await verification.consumeVerificationToken(raw)).toBe("verified")

        state.session = { user: { id: admin.id, email: admin.email!, name: admin.name ?? "" } }
        const form = new FormData()
        const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")])
        form.set("thumbnail", new File([webp], "placeholder.webp", { type: "image/webp" }))
        expect(await placeholder.savePlaceholderThumbnail(form)).toEqual({ ok: true })

        const rows = await events()
        expect(rows.map((row) => [row.action, row.actorId])).toEqual([
            ["admin.setup_complete", admin.id],
            ["workspace.create", fresh.id],
            ["auth.email_verify", fresh.id],
            ["admin.placeholder_update", admin.id],
        ])
        expect(rows[0].meta).toEqual({ smtp: false })
        expect(rows[1]).toMatchObject({ workspaceId, targetId: workspaceId, meta: { reason: "registration" } })
        expect(JSON.stringify(rows)).not.toContain("setup-password-1")
        expect(JSON.stringify(rows)).not.toContain(raw)
    })

    it("records sign-in code requests, failed passwords on the email code path, and authenticator setup starts", async () => {
        const member = await user("aud-2fa", Role.USER, await hash("right-password-1", 4))
        await db.user.update({ where: { id: member.id }, data: { emailTwoFactorEnabled: true } })
        state.mailAvailable = true

        expect(await account.sendLoginEmailTwoFactorCode(member.email, "wrong-password-1")).toEqual({
            error: expect.any(String),
        })
        expect(await account.sendLoginEmailTwoFactorCode(member.email, "right-password-1")).toEqual({ ok: true })

        signIn(member)
        expect(await account.startTotpSetup()).toMatchObject({ ok: true })

        const rows = await events()
        expect(rows.map((row) => [row.action, row.actorId])).toEqual([
            ["auth.login_failed", member.id],
            ["auth.two_factor_code_sent", member.id],
            ["profile.two_factor_setup_start", member.id],
        ])
        expect(JSON.stringify(rows)).not.toContain("right-password-1")
    })

    it("records each step of an email change, cancelled changes, and password reset and verification emails", async () => {
        const member = await user("aud-steps")
        await db.user.update({ where: { id: member.id }, data: { emailVerified: null } })
        state.mailAvailable = true
        signIn(member)

        expect(await account.requestCurrentEmailCode()).toMatchObject({ ok: true })
        const mail = vi.mocked(smtp.sendMail).mock.calls.at(-1)![0] as { text: string }
        const code = mail.text.match(/\b(\d{6})\b/)![1]
        expect(await account.confirmCurrentEmailCode(code)).toMatchObject({ ok: true })
        expect(await account.abandonEmailChange()).toMatchObject({ ok: true })

        expect(await passwordReset.requestPasswordReset(member.email)).toEqual({ ok: true })
        expect(await passwordReset.requestPasswordReset("nobody-here@example.test")).toEqual({ ok: true })
        expect(await authActions.resendVerificationEmail(member.email)).toEqual({ throttled: false })

        const rows = await events()
        expect(rows.map((row) => [row.action, row.actorId, row.meta])).toEqual([
            ["profile.code_sent", member.id, { purpose: "current_email" }],
            ["profile.code_verified", member.id, { purpose: "current_email" }],
            ["profile.change_cancelled", member.id, { change: "email" }],
            ["auth.password_reset_request", member.id, {}],
            ["auth.verification_resend", member.id, {}],
        ])
        expect(JSON.stringify(rows)).not.toContain(code)
    })

    it("records workspace switches, trash purged by the expiry sweep, and SMTP test results", async () => {
        const owner = await user("aud-misc")
        signIn(owner)
        expect(await workspaceActions.switchWorkspace(owner.workspaceId)).toEqual({ ok: true })
        await clip(owner, "old-trash", { trashedAt: new Date(Date.now() - 31 * 86_400_000) })
        await clip(owner, "fresh-trash", { trashedAt: new Date() })
        expect(await trash.purgeExpiredTrashedVideos()).toBe(1)

        const input = {
            host: "smtp.example.test",
            port: 587,
            secure: false,
            user: "mailer@example.test",
            password: "very-secret-pass",
            fromName: "AevumFlow",
            from: "noreply@example.test",
            rejectUnauthorized: true,
        }
        await settings.updateSmtpSettings(input)
        const superAdmin = await user("aud-smtp", Role.SUPER_ADMIN)
        signIn(superAdmin)
        expect(await settings.setSmtpEnabled(true)).toEqual({ ok: true })
        expect(await settings.sendSmtpTest({ ...input, to: "ops@example.test" })).toEqual({ ok: true })
        vi.mocked(smtp.deliverMail).mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.1:587"))
        expect(await settings.sendSmtpTest({ ...input, to: "ops@example.test" })).toHaveProperty("error")

        const rows = await events()
        const switched = rows.find((row) => row.action === "workspace.switch")!
        expect(switched).toMatchObject({ scope: "USER", actorId: owner.id, targetId: owner.workspaceId })
        const purged = rows.find((row) => row.action === "video.purge_expired")!
        expect(purged).toMatchObject({ scope: "WORKSPACE", actorId: null, workspaceId: owner.workspaceId, targetLabel: "old-trash" })
        expect(rows.filter((row) => row.action === "video.purge_expired")).toHaveLength(1)
        expect(rows.filter((row) => row.action === "admin.smtp_test").map((row) => row.meta)).toEqual([
            { delivered: true },
            { delivered: false },
        ])
        expect(JSON.stringify(rows)).not.toContain("very-secret-pass")
    })

    it("records a setup SMTP test without an actor, whether or not it was delivered", async () => {
        const input = {
            host: "smtp.example.test",
            port: 587,
            secure: false,
            user: "mailer@example.test",
            password: "very-secret-pass",
            fromName: "AevumFlow",
            from: "noreply@example.test",
            rejectUnauthorized: true,
            to: "ops@example.test",
        }
        expect(await setup.testSetupSmtp(input)).toEqual({ ok: true })
        vi.mocked(smtp.deliverMail).mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.1:587"))
        expect(await setup.testSetupSmtp(input)).toHaveProperty("error")

        const rows = await events()
        expect(rows.map((row) => [row.action, row.actorId, row.meta])).toEqual([
            ["admin.setup_smtp_test", null, { delivered: true }],
            ["admin.setup_smtp_test", null, { delivered: false }],
        ])
        expect(JSON.stringify(rows)).not.toContain("very-secret-pass")
    })
})
