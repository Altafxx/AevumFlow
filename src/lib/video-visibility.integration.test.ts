import { Role } from "@/lib/permission-map"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { clearTables, createTestDatabase } from "@/test-utils/test-db"
import { canWatchVideo } from "@/lib/watch-access"
import { VideoVisibility, VIDEO_VISIBILITIES, visibleVideoWhere, type VisibilityViewer } from "@/lib/video-visibility"

let testDb: ReturnType<typeof createTestDatabase>
let db: typeof import("@/lib/db-client").db

beforeAll(async () => {
    testDb = createTestDatabase()
    db = (await import("@/lib/db-client")).db
    await clearTables(db)
}, 120_000)

afterAll(async () => {
    await db.$disconnect()
    testDb.cleanup()
})

describe("visibleVideoWhere", () => {
    it("selects exactly the videos canWatchVideo allows, for every scope and kind of viewer", async () => {
        for (const id of ["owner", "member", "listed", "other"]) {
            await db.user.create({ data: { id, email: `${id}@example.test` } })
        }
        // An ID that is a prefix of another must not match.
        await db.user.create({ data: { id: "list", email: "list@example.test" } })
        const ws = await db.workspace.create({ data: { name: "WS", ownerId: "owner" } })
        const otherWs = await db.workspace.create({ data: { name: "Other", ownerId: "other" } })
        const folder = await db.folder.create({ data: { name: "F", path: `/${ws.id}/f`, workspaceId: ws.id, ownerId: "owner" } })

        const lists: string[][] = [[], ["listed"], ["listed", "member"]]
        for (const visibility of VIDEO_VISIBILITIES) {
            for (const folderID of [null, folder.id]) {
                for (const allowedUsers of lists) {
                    const label = `${visibility}-${folderID}-${allowedUsers.join("+")}`
                    await db.video.create({
                        data: {
                            title: label,
                            filename: "f.mp4",
                            path: `/video/${label}`,
                            ownerId: "owner",
                            workspaceId: ws.id,
                            folderID,
                            visibility,
                            allowedUsers: { create: allowedUsers.map((userId) => ({ userId })) },
                        },
                    })
                }
            }
        }
        await db.video.create({ data: { title: "elsewhere", filename: "f.mp4", path: "/video/elsewhere", ownerId: "other", workspaceId: otherWs.id, visibility: VideoVisibility.WORKSPACE } })

        const all = await db.video.findMany({ include: { allowedUsers: { select: { userId: true } } } })
        const viewers: VisibilityViewer[] = [
            { id: null, role: null },
            { id: "owner", role: Role.USER, workspaceIds: [ws.id], folderIds: [folder.id] },
            { id: "member", role: Role.USER },
            { id: "member", role: Role.USER, workspaceIds: [ws.id] },
            { id: "member", role: Role.USER, workspaceIds: [ws.id], folderIds: [folder.id] },
            { id: "listed", role: Role.USER },
            { id: "list", role: Role.USER },
            { id: "other", role: Role.SUPER_ADMIN, workspaceIds: [otherWs.id] },
        ]

        for (const viewer of viewers) {
            const expected = all.filter((video) => canWatchVideo(viewer, video)).map((video) => video.id).sort()
            const actual = (await db.video.findMany({ where: visibleVideoWhere(viewer), select: { id: true } })).map((video) => video.id).sort()
            expect(actual, JSON.stringify(viewer)).toEqual(expected)
        }
    })
})
