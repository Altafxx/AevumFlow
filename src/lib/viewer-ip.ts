/**
 * nginx overwrites X-Real-IP with the address it saw. The first X-Forwarded-For entry comes
 * from the client, so only the last one, which the nearest proxy appended, is used as a fallback.
 */
export function viewerIp(headers: Headers) {
    const realIp = headers.get("x-real-ip")?.trim()
    if (realIp) return realIp
    return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || null
}
