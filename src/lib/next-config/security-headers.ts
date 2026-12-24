/** Security headers Next sends on every app route; nginx adds the same set only on the HLS paths it serves itself. */
export const SECURITY_HEADERS = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
] as const

/** Next `headers()` config that applies `SECURITY_HEADERS` to all routes. */
export default async function securityHeaders() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS.map((header) => ({ ...header })) }]
}
