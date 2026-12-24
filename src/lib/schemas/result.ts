import type { ZodError } from "zod"

/** Returns the first validation issue message from a `ZodError`, or a generic fallback prompt. */
export function zodError(error: ZodError) {
    return error.issues[0]?.message ?? "Check the form and try again"
}
