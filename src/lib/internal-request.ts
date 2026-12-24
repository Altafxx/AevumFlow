import { createHmac, timingSafeEqual } from "crypto"

export const INTERNAL_TOKEN_HEADER = "x-aevumflow-internal"

/** A token for the app's calls to itself, derived from NEXTAUTH_SECRET so no extra setting is needed. */
export function internalRequestToken() {
    const secret = process.env.NEXTAUTH_SECRET
    if (!secret) throw new Error("NEXTAUTH_SECRET is not set")
    return createHmac("sha256", secret).update("aevumflow:internal-request").digest("hex")
}

/** Timing-safe check that a header token matches the internal request token; false when missing or NEXTAUTH_SECRET is unset. */
export function isInternalRequest(token: string | null | undefined) {
    if (!token) return false
    let expected: string
    try {
        expected = internalRequestToken()
    } catch {
        return false
    }
    const actual = Buffer.from(token)
    const wanted = Buffer.from(expected)
    return actual.length === wanted.length && timingSafeEqual(actual, wanted)
}
