import { z } from "zod"
import { addCalendarMonths, defaultApiKeyExpiry } from "@/lib/api-key-expiry"
import { zodError } from "@/lib/schemas/result"
import { localizeFormError } from "@/lib/i18n/form-errors"
import type { Locale } from "@/lib/i18n/messages"

const MAX_EXPIRY_MONTHS = 12 * 10

export const MAX_ACTIVE_API_KEYS = 10

export const apiKeyNameSchema = z.string().trim().min(1, "Enter a name for this key").max(60, "Name must be 60 characters or fewer").refine((name) => !/[\u0000-\u001F]/.test(name), "Name cannot include line breaks")

/** Builds a Zod schema validating an API key expiry timestamp that is in the future and within 10 years. */
export function apiKeyExpirySchema(now = new Date()) {
    const latest = addCalendarMonths(now, MAX_EXPIRY_MONTHS).getTime()
    return z.string().trim().min(1, "Choose an expiry date").superRefine((value, context) => {
        const parsed = new Date(value)
        if (!Number.isFinite(parsed.getTime())) {
            context.addIssue({ code: "custom", message: "Choose a valid expiry date" })
            return
        }
        if (parsed.getTime() <= now.getTime()) {
            context.addIssue({ code: "custom", message: "Choose an expiry date in the future" })
            return
        }
        if (parsed.getTime() > latest) {
            context.addIssue({ code: "custom", message: "Expiry must be within 10 years" })
        }
    }).transform((value) => new Date(value))
}

export type ApiKeyWriteInput = {
    disableExpiry?: boolean
    expiresAt?: string | null
    allowedOrigin?: string | null
}

/** Validates and normalizes an optional `http://` or `https://` allowed origin to its canonical `URL.origin` (blank input becomes null). */
export function normalizeAllowedOrigin(raw: string | null | undefined, locale: Locale = "en"): { value: string | null } | { error: string } {
    if (raw == null) return { value: null }
    const trimmed = raw.trim()
    if (!trimmed) return { value: null }
    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return { error: localizeFormError("Enter a valid http(s) origin, like https://example.com", locale) }
        }
        return { value: parsed.origin }
    } catch {
        return { error: localizeFormError("Enter a valid http(s) origin, like https://example.com", locale) }
    }
}

/** Checks whether a request's `Origin` or `Referer` header matches an API key's `allowedOrigin` (always true when unrestricted). */
export function requestOriginMatches(
    allowedOrigin: string | null | undefined,
    originHeader: string | null | undefined,
    refererHeader: string | null | undefined,
): boolean {
    if (!allowedOrigin) return true
    const candidates = [originHeader, refererHeader]
    for (const candidate of candidates) {
        if (!candidate) continue
        try {
            if (new URL(candidate).origin === allowedOrigin) return true
        } catch {
            // ignore malformed header
        }
    }
    return false
}

/** Parses and validates API key create/update fields, applying the default 3-month expiry when no expiry option is provided. */
export function readApiKeyWrite(
    name: string,
    input?: ApiKeyWriteInput | boolean,
    now = new Date(),
    locale: Locale = "en",
): { name: string; expiresAt: Date | null; allowedOrigin: string | null } | { error: string } {
    const parsedName = apiKeyNameSchema.safeParse(name)
    if (!parsedName.success) return { error: zodError(parsedName.error, locale) }

    if (typeof input === "boolean") {
        return input
            ? { name: parsedName.data, expiresAt: null, allowedOrigin: null }
            : { name: parsedName.data, expiresAt: defaultApiKeyExpiry(now), allowedOrigin: null }
    }

    const parsedOrigin = normalizeAllowedOrigin(input?.allowedOrigin, locale)
    if ("error" in parsedOrigin) return parsedOrigin

    if (input?.disableExpiry) return { name: parsedName.data, expiresAt: null, allowedOrigin: parsedOrigin.value }
    if (!input || !("expiresAt" in input) || input.expiresAt == null) {
        if (!input || !("expiresAt" in input)) {
            return { name: parsedName.data, expiresAt: defaultApiKeyExpiry(now), allowedOrigin: parsedOrigin.value }
        }
        return { error: localizeFormError("Choose an expiry date", locale) }
    }

    const parsedExpiry = apiKeyExpirySchema(now).safeParse(input.expiresAt)
    if (!parsedExpiry.success) return { error: zodError(parsedExpiry.error, locale) }
    return { name: parsedName.data, expiresAt: parsedExpiry.data, allowedOrigin: parsedOrigin.value }
}
