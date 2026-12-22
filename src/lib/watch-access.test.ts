import { Role } from "@/lib/permission-map"
import { describe, expect, it } from "vitest"
import { canWatchVideo, type WatchTarget, type WatchViewer } from "@/lib/watch-access"
import { VideoVisibility } from "@/lib/video-visibility"

const WORKSPACE = "ws-1"
const OTHER_WORKSPACE = "ws-2"
const FOLDER = 7

function video(overrides: Partial<WatchTarget> = {}): WatchTarget {
    return {
        visibility: VideoVisibility.PUBLIC,
        ownerId: "owner",
        allowedUsers: null,
        workspaceId: WORKSPACE,
        folderID: null,
        ...overrides,
    }
}

function viewer(overrides: Partial<WatchViewer> = {}): WatchViewer {
    return { id: null, role: null, workspaceIds: [], folderIds: [], ...overrides }
}

const user = (id: string, extra: Partial<WatchViewer> = {}) => viewer({ id, role: Role.USER, ...extra })

describe("canWatchVideo: public", () => {
    it("lets anyone watch, including anonymous viewers and strangers", () => {
        expect(canWatchVideo(viewer(), video())).toBe(true)
        expect(canWatchVideo(user("stranger"), video())).toBe(true)
    })

    it("stays public inside a folder the viewer is not in", () => {
        expect(canWatchVideo(viewer(), video({ folderID: FOLDER }))).toBe(true)
    })

    it("lets every site role reach it, including guests", () => {
        for (const role of [Role.SUPER_ADMIN, Role.ADMIN, Role.USER, Role.VIEWER, null] as const) {
            expect(canWatchVideo(viewer({ role }), video())).toBe(true)
        }
    })
})

describe("canWatchVideo: workspace", () => {
    const target = video({ visibility: VideoVisibility.WORKSPACE })

    it("lets members of the video's workspace watch", () => {
        expect(canWatchVideo(user("member", { workspaceIds: [WORKSPACE] }), target)).toBe(true)
    })

    it("denies anonymous viewers and members of other workspaces", () => {
        expect(canWatchVideo(viewer(), target)).toBe(false)
        expect(canWatchVideo(user("member", { workspaceIds: [OTHER_WORKSPACE] }), target)).toBe(false)
    })

    it("does not need folder membership when the video is in a folder", () => {
        expect(canWatchVideo(user("member", { workspaceIds: [WORKSPACE] }), video({ visibility: VideoVisibility.WORKSPACE, folderID: FOLDER }))).toBe(true)
    })
})

describe("canWatchVideo: folder", () => {
    const target = video({ visibility: VideoVisibility.FOLDER, folderID: FOLDER })

    it("lets the folder's members watch", () => {
        expect(canWatchVideo(user("member", { folderIds: [FOLDER] }), target)).toBe(true)
    })

    it("denies workspace members who are not in the folder, including its Owner", () => {
        expect(canWatchVideo(user("ws-owner", { workspaceIds: [WORKSPACE], folderIds: [99] }), target)).toBe(false)
    })

    it("denies everyone but the uploader and the allowed list when the folder is missing", () => {
        const orphan = video({ visibility: VideoVisibility.FOLDER, folderID: null })
        expect(canWatchVideo(user("member", { folderIds: [FOLDER] }), orphan)).toBe(false)
        expect(canWatchVideo(user("owner"), orphan)).toBe(true)
    })
})

describe("canWatchVideo: private", () => {
    const target = video({ visibility: VideoVisibility.PRIVATE, folderID: FOLDER })

    it("allows only the uploader", () => {
        expect(canWatchVideo(user("owner"), target)).toBe(true)
        expect(canWatchVideo(viewer(), target)).toBe(false)
        expect(canWatchVideo(user("member", { workspaceIds: [WORKSPACE], folderIds: [FOLDER] }), target)).toBe(false)
    })

    it("does not let staff watch videos they neither own nor are listed on", () => {
        expect(canWatchVideo(viewer({ id: "staff", role: Role.SUPER_ADMIN }), target)).toBe(false)
        expect(canWatchVideo(viewer({ id: "admin", role: Role.ADMIN }), target)).toBe(false)
    })
})

describe("canWatchVideo: allowed list", () => {
    it("adds listed people on every non-public scope", () => {
        for (const visibility of [VideoVisibility.WORKSPACE, VideoVisibility.FOLDER, VideoVisibility.PRIVATE] as const) {
            const target = video({ visibility, folderID: FOLDER, allowedUsers: JSON.stringify(["friend"]) })
            expect(canWatchVideo(user("friend"), target)).toBe(true)
            expect(canWatchVideo(user("stranger"), target)).toBe(false)
        }
    })

    it("treats malformed JSON as an empty list", () => {
        expect(canWatchVideo(user("friend"), video({ visibility: VideoVisibility.PRIVATE, allowedUsers: "not-json" }))).toBe(false)
    })
})