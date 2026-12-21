import { describe, expect, it } from "vitest"
import { canWatchVideo, type WatchTarget, type WatchViewer } from "@/lib/watch-access"

const WORKSPACE = "ws-1"
const OTHER_WORKSPACE = "ws-2"

function video(overrides: Partial<WatchTarget> = {}): WatchTarget {
    return {
        isPublic: true,
        ownerId: "owner",
        allowedUsers: null,
        workspaceId: WORKSPACE,
        folder: null,
        ...overrides,
    }
}

function viewer(overrides: Partial<WatchViewer> = {}): WatchViewer {
    return { id: null, role: "GUEST", workspaceIds: [], ...overrides }
}

describe("canWatchVideo: public content", () => {
    it("lets anyone watch a public video outside a folder", () => {
        expect(canWatchVideo(viewer(), video())).toBe(true)
    })

    it("lets anyone watch a public video in a public folder", () => {
        expect(canWatchVideo(viewer(), video({ folder: { isPublic: true, ownerId: "owner", allowedUsers: null } }))).toBe(true)
    })

    it("hides a public video from anonymous viewers when its folder is private", () => {
        expect(canWatchVideo(viewer(), video({ folder: { isPublic: false, ownerId: "owner", allowedUsers: null } }))).toBe(false)
    })
})

describe("canWatchVideo: private video", () => {
    const privateVideo = video({ isPublic: false })

    it("denies anonymous viewers", () => {
        expect(canWatchVideo(viewer(), privateVideo)).toBe(false)
    })

    it("allows the uploader", () => {
        expect(canWatchVideo(viewer({ id: "owner", role: "USER" }), privateVideo)).toBe(true)
    })

    it("allows users on the video's allowed list", () => {
        const listed = video({ isPublic: false, allowedUsers: JSON.stringify(["friend"]) })
        expect(canWatchVideo(viewer({ id: "friend", role: "USER" }), listed)).toBe(true)
    })

    it("denies a signed-in user who is not owner, listed or a member", () => {
        expect(canWatchVideo(viewer({ id: "stranger", role: "USER" }), privateVideo)).toBe(false)
    })

    it("allows a member of the video's workspace", () => {
        expect(canWatchVideo(viewer({ id: "member", role: "USER", workspaceIds: [WORKSPACE] }), privateVideo)).toBe(true)
    })

    it("denies a member of a different workspace", () => {
        expect(canWatchVideo(viewer({ id: "member", role: "USER", workspaceIds: [OTHER_WORKSPACE] }), privateVideo)).toBe(false)
    })

    it("does not let staff watch private videos they neither own nor belong to", () => {
        expect(canWatchVideo(viewer({ id: "staff", role: "SUPER_ADMIN" }), privateVideo)).toBe(false)
        expect(canWatchVideo(viewer({ id: "admin", role: "ADMIN" }), privateVideo)).toBe(false)
    })

    it("treats malformed allowed-user JSON as an empty list", () => {
        const broken = video({ isPublic: false, allowedUsers: "not-json" })
        expect(canWatchVideo(viewer({ id: "friend", role: "USER" }), broken)).toBe(false)
    })
})

describe("canWatchVideo: folder access", () => {
    it("lets the folder owner watch a private video inside their folder", () => {
        const inFolder = video({
            isPublic: false,
            folder: { isPublic: false, ownerId: "folder-owner", allowedUsers: null },
        })
        expect(canWatchVideo(viewer({ id: "folder-owner", role: "USER" }), inFolder)).toBe(true)
    })

    it("lets users on the folder's allowed list watch a private video inside it", () => {
        const inFolder = video({
            isPublic: false,
            folder: { isPublic: false, ownerId: "folder-owner", allowedUsers: JSON.stringify(["reviewer"]) },
        })
        expect(canWatchVideo(viewer({ id: "reviewer", role: "USER" }), inFolder)).toBe(true)
    })

    it("lets folder-listed users watch a public video in a private folder", () => {
        const inFolder = video({
            isPublic: true,
            folder: { isPublic: false, ownerId: "folder-owner", allowedUsers: JSON.stringify(["reviewer"]) },
        })
        expect(canWatchVideo(viewer({ id: "reviewer", role: "USER" }), inFolder)).toBe(true)
        expect(canWatchVideo(viewer({ id: "stranger", role: "USER" }), inFolder)).toBe(false)
    })

    it("lets workspace members watch a public video in a private folder", () => {
        const inFolder = video({
            isPublic: true,
            folder: { isPublic: false, ownerId: "folder-owner", allowedUsers: null },
        })
        expect(canWatchVideo(viewer({ id: "member", role: "USER", workspaceIds: [WORKSPACE] }), inFolder)).toBe(true)
    })
})

describe("canWatchVideo: role gate", () => {
    it("lets every site role reach public content, including guests", () => {
        for (const role of ["SUPER_ADMIN", "ADMIN", "USER", "GUEST"] as const) {
            expect(canWatchVideo(viewer({ role }), video())).toBe(true)
        }
    })
})
