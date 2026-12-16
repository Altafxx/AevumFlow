import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"

type SmtpSettings = {
    host: string
    port: number
    secure: boolean
    user?: string
    pass?: string
    from: string
    rejectUnauthorized: boolean
}

export type MailMessage = {
    to: string
    subject: string
    text: string
    html: string
}

function readFlag(name: string) {
    return process.env[name]?.trim().toLowerCase()
}

export function readSmtpConfig(): { ok: true; settings: SmtpSettings } | { ok: false; error: string } {
    const host = process.env.SMTP_HOST?.trim()
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim()

    if (!host || !from) {
        return { ok: false, error: "Email verification is not configured. Set SMTP_HOST and SMTP_FROM." }
    }

    const port = Number(process.env.SMTP_PORT?.trim() || "587")
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return { ok: false, error: "SMTP_PORT must be a number from 1 to 65535." }
    }

    // Port 465 is implicit TLS. Port 587 stays plain until STARTTLS unless SMTP_SECURE forces it.
    const secureFlag = readFlag("SMTP_SECURE")
    const secure = secureFlag === "true" || secureFlag === "1"
        || (port === 465 && secureFlag !== "false" && secureFlag !== "0")

    const user = process.env.SMTP_USER?.trim()

    return {
        ok: true,
        settings: {
            host,
            port,
            secure,
            user: user || undefined,
            pass: user ? process.env.SMTP_PASSWORD ?? "" : undefined,
            from,
            rejectUnauthorized: readFlag("SMTP_TLS_REJECT_UNAUTHORIZED") !== "false",
        },
    }
}

export function smtpConfigurationError() {
    const config = readSmtpConfig()
    return config.ok ? null : config.error
}

export async function sendMail(message: MailMessage) {
    const config = readSmtpConfig()
    if (!config.ok) {
        throw new Error(config.error)
    }

    const { settings } = config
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
