import { z } from "zod"

export const accountNameSchema = z.string().trim().min(1, "Name must be 1 to 80 characters").max(80, "Name must be 1 to 80 characters")

export const usernameSchema = z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username must be 3 to 36 characters")
    .max(36, "Username must be 3 to 36 characters")
    .regex(/^[a-z0-9][a-z0-9_-]*[a-z0-9]$/, "Username can only use letters, numbers, hyphens, and underscores")

export const dateOfBirthSchema = z
    .string()
    .trim()
    .optional()
    .default("")
    .refine((value) => {
        if (!value) return true
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
        const parsed = new Date(`${value}T00:00:00.000Z`)
        if (Number.isNaN(parsed.getTime())) return false
        return parsed.toISOString().slice(0, 10) === value && parsed <= new Date()
    }, "Enter a valid date of birth in the past")

export const userProfileDetailsSchema = z.object({
    firstName: z.string().trim().min(1, "First name is required").max(40, "First name must be 40 characters or less"),
    middleName: z.string().trim().max(40, "Middle name must be 40 characters or less").optional().default(""),
    lastName: z.string().trim().min(1, "Last name is required").max(40, "Last name must be 40 characters or less"),
    dateOfBirth: dateOfBirthSchema,
})

/** Joins non-empty trimmed name parts into a single display name. */
export function fullNameFromParts(parts: { firstName?: string | null; middleName?: string | null; lastName?: string | null }) {
    return [parts.firstName, parts.middleName, parts.lastName]
        .map((part) => part?.trim() ?? "")
        .filter(Boolean)
        .join(" ")
}

export const emailSchema = z.string().trim().toLowerCase().max(254, "Enter a valid email").regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email")

export const accountProfileSchema = z.object({
    name: accountNameSchema,
    email: emailSchema,
})

export const registerSchema = z.object({
    name: z.string().trim().min(1, "Enter a name").max(80, "Name must be 80 characters or less"),
    email: emailSchema,
    password: z.string().min(1, "Enter a password"),
})

export const passwordChangeSchema = z.object({
    password: z.string(),
    confirmation: z.string(),
}).superRefine((value, context) => {
    if (value.password !== value.confirmation) {
        context.addIssue({ code: "custom", message: "Passwords do not match" })
        return
    }
    if (value.password.length < 8) {
        context.addIssue({ code: "custom", message: "Password must be at least 8 characters" })
    }
    if (value.password.length > 72) {
        context.addIssue({ code: "custom", message: "Password must be 72 characters or less" })
    }
})
