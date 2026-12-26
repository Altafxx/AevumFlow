import { defaultApiKeyExpiry, toDateInputValue } from "@/lib/api-key-expiry"
import type { ApiKeyRecord } from "@/lib/api-key"
import type { Locale } from "@/lib/i18n/messages"
import type { Translate } from "@/lib/i18n/translator"
import type { ApiKeyWriteInput } from "@/lib/schemas/api-key"

export type ApiKeyChanges = { name: string; expiresAt: string | null; allowedOrigin: string | null }

export type ApiKeyFieldIds = { name: string; expiry: string; origin: string; disableExpiry: string }

export type CreateApiKeyAction = (name: string, input: ApiKeyWriteInput) => Promise<{ error: string | undefined } | { apiKey: ApiKeyRecord; secret: string }>

export type UpdateApiKeyAction = (id: string, name: string, input: ApiKeyWriteInput) => Promise<{ error: string | undefined } | ApiKeyChanges>

export type RevokeApiKeyAction = (id: string) => Promise<{ error: string | undefined } | object>

/** Returns the default expiry (3 calendar months from now) as a `YYYY-MM-DD` date input value. */
export function defaultExpiryDate() {
    return toDateInputValue(defaultApiKeyExpiry())
}

/** Formats an ISO timestamp as a medium date in the locale, or "Never" when null. */
export function formatWhen(iso: string | null, t: Translate, locale: Locale) {
    if (!iso) return t("workspace.keys.never")
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso))
}

/** Reports whether the key has an expiry at or before `now`. */
export function isExpired(key: Pick<ApiKeyRecord, "expiresAt">, now = Date.now()) {
    return key.expiresAt != null && new Date(key.expiresAt).getTime() <= now
}

/** Builds the key row's expiry text: never expires, expired on, or expires on. */
export function expiryLabel(key: Pick<ApiKeyRecord, "expiresAt">, t: Translate, locale: Locale) {
    if (!key.expiresAt) return t("workspace.keys.neverExpires")
    if (isExpired(key)) return t("workspace.keys.expired", { date: formatWhen(key.expiresAt, t, locale) })
    return t("workspace.keys.expires", { date: formatWhen(key.expiresAt, t, locale) })
}

/** Counts keys that have not expired, which is what the active-key limit uses. */
export function activeKeyCount(keys: Pick<ApiKeyRecord, "expiresAt">[], now = Date.now()) {
    return keys.filter((key) => !isExpired(key, now)).length
}

/** Converts a validated `readApiKeyWrite` result into the payload the create and update actions accept. */
export function toApiKeyWriteInput(parsed: { expiresAt: Date | null; allowedOrigin: string | null }): ApiKeyWriteInput {
    return {
        disableExpiry: parsed.expiresAt == null,
        expiresAt: parsed.expiresAt ? parsed.expiresAt.toISOString() : null,
        allowedOrigin: parsed.allowedOrigin,
    }
}
