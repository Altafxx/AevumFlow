import type { ZodError } from "zod"

export function zodError(error: ZodError) {
    return error.issues[0]?.message ?? "Check the form and try again"
}
