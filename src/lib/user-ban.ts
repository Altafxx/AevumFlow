import { translateEnglish, type Translate } from "@/lib/i18n/translator"

export const BAN_DURATIONS = [
    { value: "permanent", label: "Permanent", ms: null },
    { value: "1h", label: "1 hour", ms: 60 * 60 * 1000 },
    { value: "24h", label: "24 hours", ms: 24 * 60 * 60 * 1000 },
    { value: "7d", label: "7 days", ms: 7 * 24 * 60 * 60 * 1000 },
    { value: "30d", label: "30 days", ms: 30 * 24 * 60 * 60 * 1000 },
] as const

export type BanDuration = (typeof BAN_DURATIONS)[number]["value"]

/** Returns true when a user has an active ban (permanent, or temporary with `banExpiresAt` still in the future). */
export function isUserBanned(
    user: { bannedAt: Date | null; banExpiresAt?: Date | null } | null | undefined,
    now = new Date(),
): boolean {
    if (!user?.bannedAt) return false
    if (user.banExpiresAt && user.banExpiresAt <= now) return false
    return true
}

/** Resolves a ban duration preset (`"permanent"`, `"1h"`, `"24h"`, `"7d"`, `"30d"`) into a `banExpiresAt` timestamp or null; errors are worded by `t` (English by default). */
export function parseBanDuration(
    duration: string | null | undefined,
    now = new Date(),
    t: Translate = translateEnglish,
): { expiresAt: Date | null } | { error: string } {
    const value = duration?.trim() || "permanent"
    const match = BAN_DURATIONS.find((item) => item.value === value)
    if (!match) return { error: t("server.admin.unknownBanDuration") }
    return { expiresAt: match.ms == null ? null : new Date(now.getTime() + match.ms) }
}
