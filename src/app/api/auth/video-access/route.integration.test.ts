import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"
import { NextRequest } from "next/server"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { VideoVisibility } from "@/lib/video-visibility"

const state = vi.hoisted(() => ({
    token: null as { sub: string; role: string; sessionId?: string } | null,
}))

vi.mock("next-auth/jwt", () => ({
    getToken: vi.fn(async () => state.token),
}))

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db
let GET: typeof import("./route").GET
let HEAD: typeof import("./route").HEAD
let createApiKeyForUser: typeof import("@/lib/api-key").createApiKeyForUser
let createApiKeyForWorkspace: typeof import("@/lib/api-key").createApiKeyForWorkspace

beforeAll(async () => {
    testDb = createTestDatabase()
    ;({ db } = await import("@/lib/db-client"))
    ;({ GET, HEAD } = await import("./route"))
    ;({ createApiKeyForUser, createApiKeyForWorkspace } = await import("@/lib/api-key"))
})

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

beforeEach(async () => {
    await clearTables(db)
    state.token = null
})

function makeRequest(originalUri: string, headers: Record<string, string> = {}) {
    return new NextRequest("http://localhost/api/auth/video-access", {
        headers: {
            "x-original-uri": originalUri,
            ...headers,
        },
    })
}

async function seedFixture() {
    const owner = await db.user.create({
        data: { email: "owner@test.local", name: "Owner", hashedPassword: "hash", role: Role.USER },
    })
    const workspace = await db.workspace.create({
        data: {
            name: "Owner's workspace",
            ownerId: owner.id,
            members: { create: { userId: owner.id, role: WorkspaceRole.OWNER } },
        },
    })
    const folder = await db.folder.create({
        data: {
            name: "Private Folder",
            path: `/${workspace.id}/folder-uuid-1`,
            ownerId: owner.id,
            workspaceId: workspace.id,
            members: { create: { userId: owner.id } },
        },
    })
    const privateVideo = await db.video.create({
        data: {
            title: "Private",
            filename: "private.mp4",
            path: `/video/${workspace.id}/folder-uuid-1/priv-uuid-1.json/master.m3u8`,
            visibility: VideoVisibility.PRIVATE,
            ownerId: owner.id,
            workspaceId: workspace.id,
            folderID: folder.id,
        },
    })
    const publicVideo = await db.video.create({
        data: {
            title: "Public",
            filename: "public.mp4",
            path: `/video/${workspace.id}/pub-uuid-1.json/master.m3u8`,
            visibility: VideoVisibility.PUBLIC,
            ownerId: owner.id,
            workspaceId: workspace.id,
        },
    })
    return { owner, workspace, folder, privateVideo, publicVideo }
}

describe("GET/HEAD /api/auth/video-access", () => {
    it("allows anonymous access to public videos and counts one master.m3u8 view per 30 minutes", async () => {
        const { publicVideo } = await seedFixture()

        const r1 = await GET(makeRequest(publicVideo.path, { "x-real-ip": "10.0.0.1" }))
        expect(r1.status).toBe(200)

        // Second master.m3u8 from the same viewer within 30 minutes is deduped.
        const r2 = await GET(makeRequest(publicVideo.path, { "x-real-ip": "10.0.0.1" }))
        expect(r2.status).toBe(200)

        // HLS segment requests must never count as views.
        const segUri = publicVideo.path.replace("/master.m3u8", "/seg-1-v1-a1.ts")
        const r3 = await GET(makeRequest(segUri, { "x-real-ip": "10.0.0.99" }))
        expect(r3.status).toBe(200)

        const row = await db.video.findUniqueOrThrow({ where: { id: publicVideo.id }, select: { viewCount: true } })
        expect(row.viewCount).toBe(1)

        // HEAD mirrors GET status with empty body and does not count as a view.
        const head = await HEAD(makeRequest(publicVideo.path, { "x-real-ip": "10.0.0.55", "x-original-method": "HEAD" }))
        expect(head.status).toBe(200)
        const afterHead = await db.video.findUniqueOrThrow({ where: { id: publicVideo.id }, select: { viewCount: true } })
        expect(afterHead.viewCount).toBe(1)
    })

    it("enforces private video watch rules: only the owner and the allowed list, never staff or workspace and folder members", async () => {
        const { owner, workspace, folder, privateVideo } = await seedFixture()

        // Anonymous -> 401
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(401)

        // Unrelated regular user -> 403
        const stranger = await db.user.create({
            data: { email: "stranger@test.local", name: "Stranger", hashedPassword: "hash", role: Role.USER },
        })
        state.token = { sub: stranger.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(403)

        // Platform SUPER_ADMIN does NOT bypass private watch rules -> 403
        const superAdmin = await db.user.create({
            data: { email: "sa@test.local", name: "SA", hashedPassword: "hash", role: Role.SUPER_ADMIN },
        })
        state.token = { sub: superAdmin.id, role: Role.SUPER_ADMIN }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(403)

        // Owner -> 200
        state.token = { sub: owner.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)

        // Video allowedUsers -> 200
        const videoAllowed = await db.user.create({
            data: { email: "vallow@test.local", name: "VAllow", hashedPassword: "hash", role: Role.USER },
        })
        await db.video.update({
            where: { id: privateVideo.id },
            data: { allowedUsers: { create: { userId: videoAllowed.id } } },
        })
        state.token = { sub: videoAllowed.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)

        // A member of both the workspace and the folder still cannot open a PRIVATE video -> 403
        const member = await db.user.create({
            data: { email: "member@test.local", name: "Member", hashedPassword: "hash", role: Role.USER },
        })
        await db.workspaceMember.create({
            data: { workspaceId: workspace.id, userId: member.id, role: WorkspaceRole.VIEWER },
        })
        await db.folderMember.create({ data: { folderId: folder.id, userId: member.id } })
        state.token = { sub: member.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(403)

        // FOLDER scope opens it for folder members, WORKSPACE scope for workspace members.
        const wsOnly = await db.user.create({
            data: { email: "wsonly@test.local", name: "WsOnly", hashedPassword: "hash", role: Role.USER },
        })
        await db.workspaceMember.create({ data: { workspaceId: workspace.id, userId: wsOnly.id, role: WorkspaceRole.VIEWER } })

        await db.video.update({ where: { id: privateVideo.id }, data: { visibility: VideoVisibility.FOLDER } })
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)
        state.token = { sub: wsOnly.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(403)

        await db.video.update({ where: { id: privateVideo.id }, data: { visibility: VideoVisibility.WORKSPACE } })
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)
        state.token = { sub: stranger.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(403)
    })

    it("applies requireApiKeyForPublic only to PUBLIC videos", async () => {
        const { owner, privateVideo } = await seedFixture()
        await db.video.update({ where: { id: privateVideo.id }, data: { visibility: VideoVisibility.WORKSPACE } })
        await db.siteSettings.upsert({
            where: { id: 1 },
            create: { id: 1, requireApiKeyForPublic: true },
            update: { requireApiKeyForPublic: true },
        })
        state.token = { sub: owner.id, role: Role.USER }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)
    })

    it("authenticates via API key, rejects expired keys, and enforces requireApiKeyForPublic", async () => {
        const { owner, publicVideo, privateVideo } = await seedFixture()
        const created = await createApiKeyForUser(owner.id, "Stream key")
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return

        // Valid API key grants private video owned by key owner, increments useCount, and mints a playback token for playlists.
        const ok = await GET(makeRequest(privateVideo.path, { "x-api-key": created.secret }))
        expect(ok.status).toBe(200)
        const minted = ok.headers.get("x-playback-token")
        expect(minted?.startsWith("afp.")).toBe(true)
        // The minted token opens that video's segment, not another video.
        const seg = privateVideo.path.replace("master.m3u8", "seg-1-v1-a1.ts")
        const segRes = await GET(makeRequest(`${seg}?key=${encodeURIComponent(minted!)}`))
        expect(segRes.status).toBe(200)
        expect(segRes.headers.get("x-playback-token")).toBeNull()
        expect((await GET(makeRequest(`${publicVideo.path}?key=${encodeURIComponent(minted!)}`))).status).toBe(403)
        // Segments requested with an API key do not mint a playlist token.
        expect((await GET(makeRequest(seg, { "x-api-key": created.secret }))).headers.get("x-playback-token")).toBeNull()
        const keyRow = await db.apiKey.findUniqueOrThrow({ where: { id: created.apiKey.id }, select: { useCount: true } })
        expect(keyRow.useCount).toBe(1)

        // requireApiKeyForPublic blocks anonymous public access, allows API key.
        await db.siteSettings.upsert({
            where: { id: 1 },
            create: { id: 1, requireApiKeyForPublic: true },
            update: { requireApiKeyForPublic: true },
        })
        expect((await GET(makeRequest(publicVideo.path))).status).toBe(401)
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret }))).status).toBe(200)

        // Expired API key returns 401.
        await db.apiKey.update({
            where: { id: created.apiKey.id },
            data: { expiresAt: new Date(Date.now() - 1000) },
        })
        expect((await GET(makeRequest(privateVideo.path, { "x-api-key": created.secret }))).status).toBe(401)
    })

    it("playback tokens follow their API key: origin, revocation, expiry, and owner bans are checked on every request", async () => {
        const { owner, privateVideo } = await seedFixture()
        const created = await createApiKeyForUser(owner.id, "Site key")
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return
        const site = "https://app.example.test"
        await db.apiKey.update({ where: { id: created.apiKey.id }, data: { allowedOrigin: site } })

        const minted = (await GET(makeRequest(privateVideo.path, { "x-api-key": created.secret, origin: site }))).headers.get("x-playback-token")
        expect(minted?.startsWith("afp.")).toBe(true)
        const seg = privateVideo.path.replace("master.m3u8", "seg-1-v1-a1.ts")
        const segment = (headers: Record<string, string> = {}) => GET(makeRequest(`${seg}?key=${encodeURIComponent(minted!)}`, headers))

        // A copied token still works from the key's own origin and is refused from any other origin.
        expect((await segment({ origin: site })).status).toBe(200)
        expect((await segment({ origin: "https://elsewhere.example.test" })).status).toBe(403)
        expect((await segment()).status).toBe(403)

        // Revoking or expiring the key stops the token at once, even though it is not yet past its 4-hour expiry.
        await db.apiKey.update({ where: { id: created.apiKey.id }, data: { revokedAt: new Date() } })
        expect((await segment({ origin: site })).status).toBe(401)
        await db.apiKey.update({ where: { id: created.apiKey.id }, data: { revokedAt: null, expiresAt: new Date(Date.now() - 1000) } })
        expect((await segment({ origin: site })).status).toBe(401)

        // A banned owner loses personal key playback too.
        await db.apiKey.update({ where: { id: created.apiKey.id }, data: { expiresAt: null } })
        expect((await segment({ origin: site })).status).toBe(200)
        await db.user.update({ where: { id: owner.id }, data: { bannedAt: new Date() } })
        expect((await segment({ origin: site })).status).toBe(401)
    })

    it("watch-page tokens open only their Public video and stop when the signed-in viewer is banned", async () => {
        const { owner, publicVideo, privateVideo } = await seedFixture()
        const { createPlaybackToken } = await import("@/lib/playback-token")
        const seg = publicVideo.path.replace("master.m3u8", "seg-1-v1-a1.ts")
        const token = createPlaybackToken(owner.id, publicVideo.path, null, null)
        expect((await GET(makeRequest(`${seg}?key=${encodeURIComponent(token)}`))).status).toBe(200)

        await db.user.update({ where: { id: owner.id }, data: { bannedAt: new Date() } })
        expect((await GET(makeRequest(`${seg}?key=${encodeURIComponent(token)}`))).status).toBe(401)

        const anonymous = createPlaybackToken(null, publicVideo.path, null, null)
        expect((await GET(makeRequest(`${seg}?key=${encodeURIComponent(anonymous)}`))).status).toBe(200)
        expect((await GET(makeRequest(`${privateVideo.path}?key=${encodeURIComponent(anonymous)}`))).status).toBe(403)
    })

    it("workspace playback tokens stop when their workspace key is revoked", async () => {
        const { owner, workspace, publicVideo } = await seedFixture()
        const created = await createApiKeyForWorkspace(workspace.id, owner.id, "Team key")
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return
        const minted = (await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret }))).headers.get("x-playback-token")
        expect(minted?.startsWith("afp.")).toBe(true)
        const seg = publicVideo.path.replace("master.m3u8", "seg-1-v1-a1.ts")
        const segment = () => GET(makeRequest(`${seg}?key=${encodeURIComponent(minted!)}`))

        expect((await segment()).status).toBe(200)
        await db.apiKey.update({ where: { id: created.apiKey.id }, data: { revokedAt: new Date() } })
        expect((await segment()).status).toBe(401)
    })

    it("workspace API keys play Public, Workspace, and Workspace-wide Folder videos in their workspace only", async () => {
        const { owner, workspace, publicVideo, privateVideo } = await seedFixture()
        const workspaceVideo = await db.video.create({
            data: {
                title: "WS Vid",
                filename: "ws.mp4",
                path: `/video/${workspace.id}/ws-uuid-1.json/master.m3u8`,
                visibility: "WORKSPACE",
                workspaceId: workspace.id,
                ownerId: owner.id,
                isProcessing: false,
                isReady: true,
            },
        })
        const wsFolder = await db.folder.create({
            data: {
                name: "Shared",
                path: `/${workspace.id}/shared-folder`,
                workspaceId: workspace.id,
                ownerId: owner.id,
                visibility: "WORKSPACE",
            },
        })
        const inviteFolder = await db.folder.create({
            data: {
                name: "Invited",
                path: `/${workspace.id}/invite-folder`,
                workspaceId: workspace.id,
                ownerId: owner.id,
                visibility: "INVITATION",
            },
        })
        const wsFolderVideo = await db.video.create({
            data: {
                title: "WS Folder Vid",
                filename: "wsf.mp4",
                path: `/video/${workspace.id}/wsf-uuid-1.json/master.m3u8`,
                visibility: "FOLDER",
                workspaceId: workspace.id,
                folderID: wsFolder.id,
                ownerId: owner.id,
                isProcessing: false,
                isReady: true,
            },
        })
        const inviteFolderVideo = await db.video.create({
            data: {
                title: "Invite Folder Vid",
                filename: "invf.mp4",
                path: `/video/${workspace.id}/invf-uuid-1.json/master.m3u8`,
                visibility: "FOLDER",
                workspaceId: workspace.id,
                folderID: inviteFolder.id,
                ownerId: owner.id,
                isProcessing: false,
                isReady: true,
            },
        })
        const otherWs = await db.workspace.create({
            data: { name: "Other WS", ownerId: owner.id },
        })
        const otherWsPublicVideo = await db.video.create({
            data: {
                title: "Other Public",
                filename: "op.mp4",
                path: `/video/${otherWs.id}/other-pub-1.json/master.m3u8`,
                visibility: "PUBLIC",
                workspaceId: otherWs.id,
                ownerId: owner.id,
                isProcessing: false,
                isReady: true,
            },
        })

        const created = await createApiKeyForWorkspace(workspace.id, owner.id, "Team key")
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return

        // Allowed: Public, Workspace, and Workspace-wide Folder videos in this workspace
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret }))).status).toBe(200)
        const wsRes = await GET(makeRequest(workspaceVideo.path, { "x-api-key": created.secret }))
        expect(wsRes.status).toBe(200)
        const minted = wsRes.headers.get("x-playback-token")
        expect(minted?.startsWith("afp.")).toBe(true)
        const seg = workspaceVideo.path.replace("master.m3u8", "seg-1-v1-a1.ts")
        expect((await GET(makeRequest(`${seg}?key=${encodeURIComponent(minted!)}`))).status).toBe(200)
        expect((await GET(makeRequest(wsFolderVideo.path, { "x-api-key": created.secret }))).status).toBe(200)

        // Denied: Private, Invitation folder, other workspace, and trashed videos
        expect((await GET(makeRequest(privateVideo.path, { "x-api-key": created.secret }))).status).toBe(403)
        expect((await GET(makeRequest(inviteFolderVideo.path, { "x-api-key": created.secret }))).status).toBe(403)
        expect((await GET(makeRequest(otherWsPublicVideo.path, { "x-api-key": created.secret }))).status).toBe(403)

        await db.video.update({ where: { id: workspaceVideo.id }, data: { trashedAt: new Date() } })
        expect((await GET(makeRequest(workspaceVideo.path, { "x-api-key": created.secret }))).status).toBe(403)
    })

    it("enforces optional allowedOrigin on API keys", async () => {
        const { owner, publicVideo } = await seedFixture()
        const created = await createApiKeyForUser(owner.id, "Web embed", {
            disableExpiry: true,
            allowedOrigin: "https://player.example.com/some/path",
        })
        expect("secret" in created).toBe(true)
        if (!("secret" in created)) return
        expect(created.apiKey.allowedOrigin).toBe("https://player.example.com")

        // Missing Origin/Referer -> 403
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret }))).status).toBe(403)
        // Wrong Origin -> 403
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret, origin: "https://evil.example.com" }))).status).toBe(403)
        // Matching Origin -> 200
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret, origin: "https://player.example.com" }))).status).toBe(200)
        // Matching Referer -> 200
        expect((await GET(makeRequest(publicVideo.path, { "x-api-key": created.secret, referer: "https://player.example.com/watch/123" }))).status).toBe(200)
    })

    it("rejects dot segments so the checked video is the one nginx serves", async () => {
        const { workspace, publicVideo } = await seedFixture()
        const publicKey = `${workspace.id}/pub-uuid-1`
        const privateKey = `${workspace.id}/folder-uuid-1/priv-uuid-1`
        const traversal = `/video/${publicKey}.json/../../../${privateKey}.json/master.m3u8`

        expect((await GET(makeRequest(traversal))).status).toBe(403)
        expect((await GET(makeRequest(traversal.replace(/\.\./g, "%2e%2e")))).status).toBe(403)
        expect((await GET(makeRequest(publicVideo.path, { "x-original-path": traversal }))).status).toBe(403)
        expect((await GET(makeRequest(`/video/${publicKey}.json/./master.m3u8`))).status).toBe(403)
    })

    it("checks the path nginx serves, not the raw request URI", async () => {
        const { privateVideo, publicVideo } = await seedFixture()
        // nginx normalized a raw URI into the private video's path; the check must follow that.
        const request = makeRequest(publicVideo.path, { "x-original-path": privateVideo.path })
        expect((await GET(request)).status).toBe(401)
    })

    it("matches the exact stored path, not a video whose path merely ends the same way", async () => {
        const { publicVideo } = await seedFixture()
        expect((await GET(makeRequest("/video/other-workspace/pub-uuid-1.json/master.m3u8"))).status).toBe(404)
        expect((await GET(makeRequest("/video/uuid-1.json/master.m3u8"))).status).toBe(404)
        expect((await GET(makeRequest(publicVideo.path.replace("/master.m3u8", "/index-v1-a1.m3u8")))).status).toBe(200)
    })

    it("opens only the video a playback token was minted for", async () => {
        process.env.NEXTAUTH_SECRET ||= "test-secret"
        const { owner, privateVideo, publicVideo } = await seedFixture()
        const { createPlaybackToken } = await import("@/lib/playback-token")
        const created = await createApiKeyForUser(owner.id, "Token key")
        if (!("secret" in created)) throw new Error("key not created")
        const token = createPlaybackToken(owner.id, publicVideo.path, null, created.apiKey.id)

        expect((await GET(makeRequest(`${publicVideo.path}?key=${token}`))).status).toBe(200)
        expect((await GET(makeRequest(`${privateVideo.path}?key=${token}`))).status).toBe(403)

        const ownToken = createPlaybackToken(owner.id, privateVideo.path, null, created.apiKey.id)
        expect((await GET(makeRequest(`${privateVideo.path}?key=${ownToken}`))).status).toBe(200)
    })

    it("refuses a session cookie whose session was revoked or whose account is banned, until a temporary ban expires", async () => {
        const { owner, privateVideo } = await seedFixture()
        const { createUserSession, revokeUserSessionById } = await import("@/lib/user-sessions")

        const sessionId = await createUserSession(owner.id)
        state.token = { sub: owner.id, role: Role.USER, sessionId }
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)

        await revokeUserSessionById(owner.id, sessionId)
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(401)

        state.token = { sub: owner.id, role: Role.USER, sessionId: await createUserSession(owner.id) }
        await db.user.update({ where: { id: owner.id }, data: { bannedAt: new Date() } })
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(401)

        await db.user.update({ where: { id: owner.id }, data: { banExpiresAt: new Date(Date.now() - 1000) } })
        expect((await GET(makeRequest(privateVideo.path))).status).toBe(200)
    })

    it("plays Folder-scope videos by the folder's privacy, not by leftover member rows", async () => {
        const { owner, workspace, folder } = await seedFixture()
        const member = await db.user.create({
            data: { email: "member@test.local", name: "Member", hashedPassword: "hash", role: Role.USER },
        })
        await db.workspaceMember.create({ data: { workspaceId: workspace.id, userId: member.id, role: WorkspaceRole.MEMBER } })
        const folderVideo = await db.video.create({
            data: {
                title: "Folder",
                filename: "folder.mp4",
                path: `/video/${workspace.id}/folder-uuid-2.json/master.m3u8`,
                visibility: VideoVisibility.FOLDER,
                ownerId: owner.id,
                workspaceId: workspace.id,
                folderID: folder.id,
            },
        })
        state.token = { sub: member.id, role: Role.USER }

        expect((await GET(makeRequest(folderVideo.path))).status).toBe(403)

        await db.folder.update({ where: { id: folder.id }, data: { visibility: "WORKSPACE" } })
        expect((await GET(makeRequest(folderVideo.path))).status).toBe(200)

        await db.folderMember.create({ data: { folderId: folder.id, userId: member.id } })
        await db.folder.update({ where: { id: folder.id }, data: { visibility: "PRIVATE" } })
        expect((await GET(makeRequest(folderVideo.path))).status).toBe(403)

        await db.folder.update({ where: { id: folder.id }, data: { visibility: "INVITATION" } })
        expect((await GET(makeRequest(folderVideo.path))).status).toBe(200)

        await db.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: member.id } } })
        expect((await GET(makeRequest(folderVideo.path))).status).toBe(403)
    })
})
