import { createHmac } from "crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createPlaybackToken, verifyPlaybackToken, videoFileKey } from "./playback-token"
import { isMasterPlaylist, playbackViewerKey } from "./playback-stats"

vi.mock("@/lib/db-client", () => ({ db: {} }))

const PATH = "/video/ws-1/folder-1/vid-1.json/master.m3u8"

afterEach(() => {
    vi.useRealTimers()
})

describe("videoFileKey", () => {
    it("extracts the storage key from a stream path", () => {
        expect(videoFileKey(PATH)).toBe("ws-1/folder-1/vid-1")
        expect(videoFileKey("/video/ws-1/vid-2.json/seg-1.ts")).toBe("ws-1/vid-2")
        expect(videoFileKey("/other/path")).toBe("")
    })
})

describe("playback tokens", () => {
    it("round-trips the user and file key", () => {
        const token = createPlaybackToken("user-1", PATH, null, "key-1")
        expect(token.startsWith("afp.")).toBe(true)
        expect(verifyPlaybackToken(token)).toEqual({ userId: "user-1", workspaceId: null, apiKeyId: "key-1", fileKey: "ws-1/folder-1/vid-1" })
    })

    it("rejects tampered bodies and signatures", () => {
        const token = createPlaybackToken("user-1", PATH, null, "key-1")
        const [body, sig] = token.slice(4).split(".")
        const forgedBody = Buffer.from(JSON.stringify({ u: "attacker", f: "ws-1/folder-1/vid-1", e: 9_999_999_999 }))
            .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
        expect(verifyPlaybackToken(`afp.${forgedBody}.${sig}`)).toBeNull()
        expect(verifyPlaybackToken(`afp.${body}.${sig.slice(0, -2)}xx`)).toBeNull()
        expect(verifyPlaybackToken(`afp.${body}`)).toBeNull()
        expect(verifyPlaybackToken("af_notaplaybacktoken")).toBeNull()
    })

    it("rejects tokens signed with another secret", () => {
        const token = createPlaybackToken("user-1", PATH, null, "key-1")
        const original = process.env.NEXTAUTH_SECRET
        process.env.NEXTAUTH_SECRET = "a-different-secret"
        try {
            expect(verifyPlaybackToken(token)).toBeNull()
        } finally {
            process.env.NEXTAUTH_SECRET = original
        }
    })

    it("expires after 4 hours", () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-21T00:00:00.000Z"))
        const token = createPlaybackToken("user-1", PATH, null, "key-1")
        vi.setSystemTime(new Date("2026-12-21T03:59:00.000Z"))
        expect(verifyPlaybackToken(token)).not.toBeNull()
        vi.setSystemTime(new Date("2026-12-21T04:00:01.000Z"))
        expect(verifyPlaybackToken(token)).toBeNull()
    })

    it("keeps a watch-page token with no API key and rejects a non-string key ID", () => {
        const page = createPlaybackToken("user-1", PATH, null, null)
        expect(verifyPlaybackToken(page)).toEqual({ userId: "user-1", workspaceId: null, apiKeyId: null, fileKey: "ws-1/folder-1/vid-1" })

        const sign = (payload: object) => {
            const body = Buffer.from(JSON.stringify(payload)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
            const sig = createHmac("sha256", process.env.NEXTAUTH_SECRET!).update(body).digest("base64")
                .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
            return `afp.${body}.${sig}`
        }
        const e = Math.floor(Date.now() / 1000) + 600
        expect(verifyPlaybackToken(sign({ u: "user-1", k: 42, f: "ws-1/vid-1", e }))).toBeNull()
        expect(verifyPlaybackToken(sign({ u: "user-1", k: "", f: "ws-1/vid-1", e }))).toBeNull()
        // A token with neither a key nor the watch-page marker (for example one minted before keys were recorded) is refused.
        expect(verifyPlaybackToken(sign({ u: "user-1", f: "ws-1/vid-1", e }))).toBeNull()
        expect(verifyPlaybackToken(sign({ u: "user-1", w: "ws-1", f: "ws-1/vid-1", e }))).toBeNull()
    })

    it("rejects a token without a file key", () => {
        expect(verifyPlaybackToken(createPlaybackToken("user-1", "/not/a/video", null, "key-1"))).toBeNull()
    })

    it("fails closed when the secret is missing", () => {
        const token = createPlaybackToken("user-1", PATH, null, "key-1")
        const original = process.env.NEXTAUTH_SECRET
        delete process.env.NEXTAUTH_SECRET
        try {
            expect(verifyPlaybackToken(token)).toBeNull()
            expect(() => createPlaybackToken("user-1", PATH, null, "key-1")).toThrow("NEXTAUTH_SECRET is not set")
        } finally {
            process.env.NEXTAUTH_SECRET = original
        }
    })
})

describe("playback stats helpers", () => {
    it("counts only master playlists", () => {
        expect(isMasterPlaylist(PATH)).toBe(true)
        expect(isMasterPlaylist(`${PATH}?key=abc`)).toBe(true)
        expect(isMasterPlaylist("/video/ws-1/vid-1.json/index-v1-a1.m3u8")).toBe(false)
        expect(isMasterPlaylist("/video/ws-1/vid-1.json/seg-1-v1-a1.ts")).toBe(false)
    })

    it("keys a viewer by API key, then user, then hashed IP", () => {
        expect(playbackViewerKey({ apiKeyId: "k1", userId: "u1", ip: "1.2.3.4" })).toBe("key:k1")
        expect(playbackViewerKey({ userId: "u1", ip: "1.2.3.4" })).toBe("user:u1")
        const ipKey = playbackViewerKey({ ip: "1.2.3.4" })
        expect(ipKey).toMatch(/^ip:[a-f0-9]{16}$/)
        expect(ipKey).not.toContain("1.2.3.4")
        expect(playbackViewerKey({ ip: " 1.2.3.4 " })).toBe(ipKey)
        expect(playbackViewerKey({})).toBe(playbackViewerKey({ ip: "unknown" }))
    })
})
