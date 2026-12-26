import type { ZodError } from "zod"
import { localizeFormError } from "@/lib/i18n/form-errors"
import type { Locale } from "@/lib/i18n/messages"

/** Returns the first validation issue message from a `ZodError` (or a generic fallback prompt), translated into `locale`. */
export function zodError(error: ZodError, locale: Locale = "en") {
    return localizeFormError(error.issues[0]?.message ?? "Check the form and try again", locale)
}
