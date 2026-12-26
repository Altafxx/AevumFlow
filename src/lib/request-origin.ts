import allowedOrigins from "@/lib/next-config/allowed-origin"

/** Whether `host` equals `pattern`, or is a subdomain of it when the pattern starts with `*.`. */
function hostMatches(host: string, pattern: string) {
    const expected = pattern.trim().toLowerCase()
    if (!expected) return false
    if (expected.startsWith("*.")) return host.endsWith(expected.slice(1))
    return host === expected
}

/**
 * Whether a request's `Origin` (when sent) is the request's own host or one of the server-action allowed
 * origins, matching Next's server action cross-site check. Requests without an `Origin` header pass.
 */
export function isAllowedRequestOrigin(headers: Headers) {
    const origin = headers.get("origin")
    if (!origin) return true
    let host: string
    try {
        host = new URL(origin).host.toLowerCase()
    } catch {
        return false
    }
    const candidates = [headers.get("x-forwarded-host"), headers.get("host"), ...allowedOrigins()]
    return candidates.some((pattern) => pattern != null && hostMatches(host, pattern))
}
