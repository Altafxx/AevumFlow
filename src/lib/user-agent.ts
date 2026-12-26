/**
 * Pure, client-safe user-agent labeler for active session listings.
 */
export function describeUserAgent(userAgent: string | null | undefined): string {
    const ua = userAgent?.trim() ?? ""
    if (!ua) return "Unknown device"

    const browser =
        /Edg\//i.test(ua) ? "Edge"
            : /OPR\/|Opera/i.test(ua) ? "Opera"
                : /Firefox\//i.test(ua) ? "Firefox"
                    : /Chrome\/|CriOS\//i.test(ua) ? "Chrome"
                        : /Safari\//i.test(ua) ? "Safari"
                            : "Browser"

    const os =
        /iPhone|iPad|iPod/i.test(ua) ? "iOS"
            : /Android/i.test(ua) ? "Android"
                : /Mac OS X|Macintosh/i.test(ua) ? "macOS"
                    : /Windows/i.test(ua) ? "Windows"
                        : /Linux/i.test(ua) ? "Linux"
                            : null

    return os ? `${browser} on ${os}` : browser
}
