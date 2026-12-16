import { db } from "@/lib/db-client"
import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"

export type SmtpSettings = {
    host: string
    port: number
    secure: boolean
    user?: string
    pass?: string
    from: string
    rejectUnauthorized: boolean
}

export type SmtpAdminView = {
    host: string
    port: number
    secure: boolean
    user: string
    from: string
    rejectUnauthorized: boolean
    passwordSet: boolean
}

export type MailMessage = {
    to: string
    subject: string
    text: string
    html: string
}

const EMPTY_ADMIN_VIEW: SmtpAdminView = {
    host: "",
    port: 587,
    secure: false,
    user: "",
    from: "",
    rejectUnauthorized: true,
    passwordSet: false,
}

function readFlag(name: string) {
    return process.env[name]?.trim().toLowerCase()
}

export function parseSmtpSettings(input: {
    host: string
    port: number
    secure: boolean
    user: string
    pass: string
    from: string
    rejectUnauthorized: boolean
}): { ok: true; settings: SmtpSettings } | { ok: false; error: string } {
    const host = input.host.trim()
    const user = input.user.trim()
    const from = input.from.trim() || user

    if (!host || !from) {
        return { ok: false, error: "Set the SMTP host and the From address." }
    }

    if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
        return { ok: false, error: "SMTP port must be a number from 1 to 65535." }
    }

    return {
        ok: true,
        settings: {
            host,
            port: input.port,
            secure: input.secure,
            user: user || undefined,
            pass: user ? input.pass : undefined,
            from,
            rejectUnauthorized: input.rejectUnauthorized,
        },
    }
}

function readEnvSmtpConfig(): { ok: true; settings: SmtpSettings } | { ok: false; error: string } {
    const host = process.env.SMTP_HOST?.trim() ?? ""
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || ""
    if (!host || !from) {
        return { ok: false, error: "Email verification is not configured. Set SMTP_HOST and SMTP_FROM." }
    }

    const port = Number(process.env.SMTP_PORT?.trim() || "587")
    const secureFlag = readFlag("SMTP_SECURE")
    const secure = secureFlag === "true" || secureFlag === "1"
        || (port === 465 && secureFlag !== "false" && secureFlag !== "0")

    return parseSmtpSettings({
        host,
        port,
        secure,
        user: process.env.SMTP_USER?.trim() ?? "",
        pass: process.env.SMTP_PASSWORD ?? "",
        from,
        rejectUnauthorized: readFlag("SMTP_TLS_REJECT_UNAUTHORIZED") !== "false",
    })
}

export async function resolveSmtpConfig(): Promise<{ ok: true; settings: SmtpSettings } | { ok: false; error: string }> {
    const row = await db.siteSettings.findUnique({ where: { id: 1 } })
    if (row?.smtpHost?.trim()) {
        return parseSmtpSettings({
            host: row.smtpHost,
            port: row.smtpPort ?? 587,
            secure: row.smtpSecure ?? row.smtpPort === 465,
            user: row.smtpUser ?? "",
            pass: row.smtpPassword ?? "",
            from: row.smtpFrom ?? "",
            rejectUnauthorized: row.smtpTlsRejectUnauthorized,
        })
    }

    return readEnvSmtpConfig()
}

export async function getSmtpAdminView(): Promise<SmtpAdminView> {
    const config = await resolveSmtpConfig()
    if (!config.ok) return EMPTY_ADMIN_VIEW

    return {
        host: config.settings.host,
        port: config.settings.port,
        secure: config.settings.secure,
        user: config.settings.user ?? "",
        from: config.settings.from,
        rejectUnauthorized: config.settings.rejectUnauthorized,
        passwordSet: Boolean(config.settings.pass),
    }
}

export async function composeSmtpSettings(input: {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    from: string
    rejectUnauthorized: boolean
}) {
    let pass = input.password
    if (!pass.trim()) {
        const current = await resolveSmtpConfig()
        pass = current.ok ? current.settings.pass ?? "" : ""
    }

    return parseSmtpSettings({
        host: input.host,
        port: input.port,
        secure: input.secure,
        user: input.user,
        pass,
        from: input.from,
        rejectUnauthorized: input.rejectUnauthorized,
    })
}

export async function smtpConfigurationError() {
    const config = await resolveSmtpConfig()
    return config.ok ? null : config.error
}

export function mailErrorMessage(error: unknown, pass?: string) {
    const message = error instanceof Error ? error.message : "Could not send the email."
    const redacted = pass && pass.length > 0 ? message.split(pass).join("******") : message
    return redacted.slice(0, 300)
}

export async function deliverMail(settings: SmtpSettings, message: MailMessage) {
    const options: SMTPTransport.Options = {
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        tls: {
            rejectUnauthorized: settings.rejectUnauthorized,
        },
    }

    if (settings.user) {
        options.auth = {
            user: settings.user,
            pass: settings.pass ?? "",
        }
    }

    const transport = nodemailer.createTransport(options)
    try {
        await transport.sendMail({
            from: settings.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
            html: message.html,
        })
    } finally {
        transport.close()
    }
}

export async function sendMail(message: MailMessage) {
    const config = await resolveSmtpConfig()
    if (!config.ok) {
        throw new Error(config.error)
    }

    await deliverMail(config.settings, message)
}
