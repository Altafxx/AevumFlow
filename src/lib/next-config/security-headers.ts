/** Security headers Next sends on every app route; nginx adds the same set only on the HLS paths it serves itself. */
export const SECURITY_HEADERS = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
] as const

/**
 * Report-only policy. Violations are reported to the browser console and the `securitypolicyviolation` event but never blocked.
 * Inline scripts and styles stay allowed because Next and Plyr need them. The dev server also needs `unsafe-eval` for hot reload,
 * so that is allowed only outside production. It is enforced only after the violations are cleared.
 */
const SCRIPT_SRC = process.env.NODE_ENV === "production" ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'"

export const CONTENT_SECURITY_POLICY_REPORT_ONLY = [
    "default-src 'self'",
    `script-src ${SCRIPT_SRC}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
].join("; ")

/** Next `headers()` config that applies `SECURITY_HEADERS` and the report-only policy to all routes. */
export default async function securityHeaders() {
    return [{
        source: "/:path*",
        headers: [
            ...SECURITY_HEADERS.map((header) => ({ ...header })),
            { key: "Content-Security-Policy-Report-Only", value: CONTENT_SECURITY_POLICY_REPORT_ONLY },
        ],
    }]
}
