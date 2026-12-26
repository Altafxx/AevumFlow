import { createHmac, timingSafeEqual } from "crypto"

const PREFIX = "afp."
const TTL_SECONDS = 60 * 60 * 4

function signingSecret() {
    const secret = process.env.NEXTAUTH_SECRET
    if (!secret) throw new Error("NEXTAUTH_SECRET is not set")
    return secret
}

function encode(value: Buffer) {
    return value.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function decode(value: string) {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4))
    return Buffer.from(padded + pad, "base64")
}

/** Extracts the storage key (the part between `/video/` and `.json`) from a playback path; empty string if absent. */
export function videoFileKey(path: string) {
    const match = path.match(/\/video\/(.+?)\.json/)
    return match?.[1] ?? ""
}

/**
 * Issues an `afp.`-prefixed HMAC-signed playback token (signed with NEXTAUTH_SECRET) binding the viewer, optional workspace,
 * the API key that minted it (null for a watch-page token for a Public video), and the video's storage key, valid for 4 hours.
 */
export function createPlaybackToken(userId: string | null, path: string, workspaceId: string | null, apiKeyId: string | null) {
    const fileKey = videoFileKey(path)
    const body = encode(Buffer.from(JSON.stringify({
        u: userId,
        ...(workspaceId ? { w: workspaceId } : {}),
        // An API-key token names its key (`k`); a watch-page token is marked `p`. Tokens with neither are refused,
        // so tokens minted before keys were recorded stop working at deploy.
        ...(apiKeyId ? { k: apiKeyId } : { p: "watch" }),
        f: fileKey,
        e: Math.floor(Date.now() / 1000) + TTL_SECONDS,
    })))
    const sig = encode(createHmac("sha256", signingSecret()).update(body).digest())
    return `${PREFIX}${body}.${sig}`
}

/**
 * Verifies a playback token's signature (timing-safe), shape, and expiry; returns its user, workspace, file key, and the
 * API key that minted it (null for a watch-page token). The caller re-checks the key, or the viewer's ban, on every request.
 */
export function verifyPlaybackToken(token: string) {
    if (!token.startsWith(PREFIX)) return null
    const rest = token.slice(PREFIX.length)
    const dot = rest.lastIndexOf(".")
    if (dot <= 0) return null

    const body = rest.slice(0, dot)
    const sig = rest.slice(dot + 1)
    let expected = ""
    try {
        expected = encode(createHmac("sha256", signingSecret()).update(body).digest())
    } catch {
        return null
    }

    const actualBuf = Buffer.from(sig)
    const expectedBuf = Buffer.from(expected)
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) return null

    try {
        const parsed = JSON.parse(decode(body).toString()) as { u?: unknown; w?: unknown; k?: unknown; p?: unknown; f?: unknown; e?: unknown }
        if ((typeof parsed.u !== "string" && parsed.u !== null) || typeof parsed.f !== "string" || typeof parsed.e !== "number") return null
        if (parsed.w !== undefined && typeof parsed.w !== "string" && parsed.w !== null) return null
        if (parsed.k !== undefined && (typeof parsed.k !== "string" || !parsed.k)) return null
        if (parsed.k === undefined && parsed.p !== "watch") return null
        if (parsed.e < Math.floor(Date.now() / 1000)) return null
        if (!parsed.f) return null
        return {
            userId: parsed.u,
            workspaceId: typeof parsed.w === "string" ? parsed.w : null,
            apiKeyId: typeof parsed.k === "string" ? parsed.k : null,
            fileKey: parsed.f,
        }
    } catch {
        return null
    }
}
