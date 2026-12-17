import { z } from "zod"
import { addCalendarMonths, defaultApiKeyExpiry } from "@/lib/api-key-expiry"
import { zodError } from "@/lib/schemas/result"

const MAX_EXPIRY_MONTHS = 12 * 10

export const apiKeyNameSchema = z.string().trim().min(1, "Enter a name for this key").max(60, "Name must be 60 characters or fewer").refine((name) => !/[\u0000-\u001F]/.test(name), "Name cannot include line breaks")

export function apiKeyExpirySchema(now = new Date()) {
    const latest = addCalendarMonths(now, MAX_EXPIRY_MONTHS).getTime()
    return z.string().trim().min(1, "Choose an expiry date").superRefine((value, context) => {
        const parsed = new Date(value)
        if (!Number.isFinite(parsed.getTime())) {
            context.addIssue({ code: z.ZodIssueCode.custom, message: "Choose a valid expiry date" })
            return
        }
        if (parsed.getTime() <= now.getTime()) {
            context.addIssue({ code: z.ZodIssueCode.custom, message: "Choose an expiry date in the future" })
            return
        }
        if (parsed.getTime() > latest) {
            context.addIssue({ code: z.ZodIssueCode.custom, message: "Expiry must be within 10 years" })
        }
    }).transform((value) => new Date(value))
}

export type ApiKeyWriteInput = {
    disableExpiry?: boolean
    expiresAt?: string | null
}

export function readApiKeyWrite(name: string, input?: ApiKeyWriteInput | boolean, now = new Date()): { name: string; expiresAt: Date | null } | { error: string } {
    const parsedName = apiKeyNameSchema.safeParse(name)
    if (!parsedName.success) return { error: zodError(parsedName.error) }

    if (typeof input === "boolean") {
        return input
            ? { name: parsedName.data, expiresAt: null }
            : { name: parsedName.data, expiresAt: defaultApiKeyExpiry(now) }
    }
    if (input?.disableExpiry) return { name: parsedName.data, expiresAt: null }
    if (!input || !("expiresAt" in input) || input.expiresAt == null) {
        if (!input || !("expiresAt" in input)) return { name: parsedName.data, expiresAt: defaultApiKeyExpiry(now) }
        return { error: "Choose an expiry date" }
    }

    const parsedExpiry = apiKeyExpirySchema(now).safeParse(input.expiresAt)
    if (!parsedExpiry.success) return { error: zodError(parsedExpiry.error) }
    return { name: parsedName.data, expiresAt: parsedExpiry.data }
}
