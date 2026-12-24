import type { TranslationKey } from "@/lib/i18n/messages"

export const STEPS = [
    {
        title: "auth.setup.steps.credentials.title",
        description: "auth.setup.steps.credentials.description",
    },
    {
        title: "auth.setup.steps.communications.title",
        description: "auth.setup.steps.communications.description",
    },
    {
        title: "auth.setup.steps.personalize.title",
        description: "auth.setup.steps.personalize.description",
    },
] as const satisfies readonly { title: TranslationKey; description: TranslationKey }[]

export type SetupSmtpValues = {
    host: string
    port: string
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}

/** Converts the SMTP form values into the input shape the setup actions expect, parsing the port as a number. */
export function toSmtpInput(values: SetupSmtpValues) {
    return {
        host: values.host,
        port: Number(values.port),
        secure: values.secure,
        user: values.user,
        password: values.password,
        fromName: values.fromName,
        from: values.from,
        rejectUnauthorized: values.rejectUnauthorized,
    }
}

/** Returns the translation key for the first problem with the super-admin email and passwords, or null when they are valid. */
export function credentialsErrorKey(email: string, password: string, confirmPassword: string): TranslationKey | null {
    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !normalizedEmail.includes("@")) return "auth.setup.invalidEmail"
    if (password.length < 8) return "auth.setup.passwordShort"
    if (password !== confirmPassword) return "auth.setup.passwordMismatch"
    return null
}

/** Returns the translation key for the first problem with the SMTP host, From address, or port (1–65535), or null when they are valid. */
export function communicationsErrorKey(host: string, from: string, port: string): TranslationKey | null {
    if (!host.trim() || !from.trim()) return "auth.setup.smtpRequired"
    const parsedPort = Number(port)
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        return "auth.setup.smtpPort"
    }
    return null
}
