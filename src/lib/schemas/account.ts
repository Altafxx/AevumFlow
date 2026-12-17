import { z } from "zod"

export const accountNameSchema = z.string().trim().min(1, "Name must be 1 to 80 characters").max(80, "Name must be 1 to 80 characters")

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
        context.addIssue({ code: z.ZodIssueCode.custom, message: "Passwords do not match" })
        return
    }
    if (value.password.length < 8) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "Password must be at least 8 characters" })
    }
    if (value.password.length > 72) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "Password must be 72 characters or less" })
    }
})
