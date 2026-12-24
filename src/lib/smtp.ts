import { db } from "@/lib/db-client"
import { emailSchema } from "@/lib/schemas/account"
import { renderEmail } from "@/lib/email-template"
import { getServerTranslations } from "@/lib/i18n/server"
import { translateEnglish, type Translate } from "@/lib/i18n/translator"
import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"

export type SmtpSettings = {
    host: string
    port: number
    secure: boolean
    user?: string
    pass?: string
    fromName: string
    fromAddress: string
    from: string
    rejectUnauthorized: boolean
}

export type SmtpAdminView = {
    host: string
    port: number
    secure: boolean
    user: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
    passwordSet: boolean
    enabled: boolean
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
    fromName: "",
    from: "",
    rejectUnauthorized: true,
    passwordSet: false,
    enabled: true,
}

function readFlag(name: string) {
    return process.env[name]?.trim().toLowerCase()
}

/** Parses a mailbox string (`"Name <addr>"` or bare address) into separate display name and email address parts. */
export function splitMailbox(value: string) {
    const trimmed = value.trim()
    const wrapped = trimmed.match(/^(.*)<([^<>]+)>\s*$/)
    if (!wrapped) return { name: "", address: trimmed }

    let name = wrapped[1].trim()
    if (name.startsWith('"') && name.endsWith('"') && name.length >= 2) {
        name = name.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\")
    }

    return { name: name.trim(), address: wrapped[2].trim() }
}

function senderName(value: string, t: Translate): { ok: true; name: string } | { ok: false; error: string } {
    const name = value.replace(/\s+/g, " ").trim()
    if (name.length > 80) return { ok: false, error: t("server.smtp.nameTooLong") }
    if (/[\r\n<>"]/.test(name)) return { ok: false, error: t("server.smtp.nameInvalidChars") }
    return { ok: true, name }
}

/** Formats a display name and email address into a mailbox header string. */
export function formatMailbox(name: string, address: string) {
    return name ? `${name} <${address}>` : address
}

/** Validates and normalizes raw SMTP fields (host, port 1–65535, From address, and optional display name); errors are worded by `t` (English by default). */
export function parseSmtpSettings(input: {
    host: string
    port: number
    secure: boolean
    user: string
    pass: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}, t: Translate = translateEnglish): { ok: true; settings: SmtpSettings } | { ok: false; error: string } {
    const host = input.host.trim()
    const user = input.user.trim()
    const mailbox = splitMailbox(input.from.trim() || user)
    const address = emailSchema.safeParse(mailbox.address)
    const name = senderName(input.fromName.trim() || mailbox.name, t)

    if (!host || !address.success) {
        return { ok: false, error: t("server.smtp.hostAndFrom") }
    }

    if (!name.ok) return name

    if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
        return { ok: false, error: t("server.smtp.portRange") }
    }

    return {
        ok: true,
        settings: {
            host,
            port: input.port,
            secure: input.secure,
            user: user || undefined,
            pass: user ? input.pass : undefined,
            fromName: name.name,
            fromAddress: address.data,
            from: formatMailbox(name.name, address.data),
            rejectUnauthorized: input.rejectUnauthorized,
        },
    }
}

/** Reads fallback SMTP configuration from `SMTP_*` environment variables and validates it. */
function readEnvSmtpConfig(t: Translate): { ok: true; settings: SmtpSettings } | { ok: false; error: string } {
    const host = process.env.SMTP_HOST?.trim() ?? ""
    const mailbox = splitMailbox(process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || "")
    const envName = process.env.SMTP_FROM_NAME
    if (!host || !mailbox.address) {
        return { ok: false, error: t("server.smtp.envNotConfigured") }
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
        fromName: envName !== undefined ? envName : mailbox.name,
        from: mailbox.address,
        rejectUnauthorized: readFlag("SMTP_TLS_REJECT_UNAUTHORIZED") !== "false",
    }, t)
}

/** Loads saved SMTP settings from `siteSettings` (id 1), falling back to environment variables if no DB host is set. */
async function loadSmtpConfig(t: Translate = translateEnglish): Promise<{ ok: true; settings: SmtpSettings } | { ok: false; error: string }> {
    const row = await db.siteSettings.findUnique({ where: { id: 1 } })
    if (row?.smtpHost?.trim()) {
        const mailbox = splitMailbox(row.smtpFrom ?? "")
        return parseSmtpSettings({
            host: row.smtpHost,
            port: row.smtpPort ?? 587,
            secure: row.smtpSecure ?? row.smtpPort === 465,
            user: row.smtpUser ?? "",
            pass: row.smtpPassword ?? "",
            fromName: row.smtpFromName ?? mailbox.name,
            from: mailbox.address,
            rejectUnauthorized: row.smtpTlsRejectUnauthorized,
        }, t)
    }

    return readEnvSmtpConfig(t)
}

/** Returns whether SMTP delivery is enabled in `siteSettings` (defaults to true when no row exists). */
export async function isSmtpEnabled() {
    const row = await db.siteSettings.findUnique({
        where: { id: 1 },
        select: { smtpEnabled: true },
    })
    return row?.smtpEnabled ?? true
}

/** Resolves the active SMTP configuration, returning an error (worded by `t`, English by default) if SMTP is disabled or misconfigured. */
export async function resolveSmtpConfig(t: Translate = translateEnglish): Promise<{ ok: true; settings: SmtpSettings } | { ok: false; error: string }> {
    if (!await isSmtpEnabled()) {
        return { ok: false, error: t("server.smtp.turnedOff") }
    }
    return loadSmtpConfig(t)
}

/** Returns whether SMTP is both enabled and validly configured for sending mail. */
export async function mailDeliveryAvailable() {
    return (await smtpConfigurationError()) === null
}

/** Returns the admin-safe SMTP view (omitting the password and exposing `passwordSet` instead), even when SMTP is disabled. */
export async function getSmtpAdminView(): Promise<SmtpAdminView> {
    const [config, enabled] = await Promise.all([loadSmtpConfig(), isSmtpEnabled()])
    if (!config.ok) return { ...EMPTY_ADMIN_VIEW, enabled }

    return {
        host: config.settings.host,
        port: config.settings.port,
        secure: config.settings.secure,
        user: config.settings.user ?? "",
        fromName: config.settings.fromName,
        from: config.settings.fromAddress,
        rejectUnauthorized: config.settings.rejectUnauthorized,
        passwordSet: Boolean(config.settings.pass),
        enabled,
    }
}

/** Whether the submitted host and port point at the same server as the saved SMTP settings. */
function sameSmtpServer(saved: SmtpSettings, host: string, port: number) {
    return saved.host.toLowerCase() === host.trim().toLowerCase() && saved.port === Number(port)
}

/**
 * Validates submitted SMTP settings in the request locale. A blank password reuses the saved one only
 * when the host and port are unchanged, so the saved password is never sent to a different server.
 */
export async function composeSmtpSettings(input: {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}) {
    const { t } = await getServerTranslations()
    let pass = input.password
    if (!pass.trim()) {
        const current = await loadSmtpConfig()
        const saved = current.ok ? current.settings.pass ?? "" : ""
        if (saved && current.ok && sameSmtpServer(current.settings, input.host, input.port)) {
            pass = saved
        } else if (saved && input.user.trim()) {
            return { ok: false as const, error: t("server.smtp.passwordRequired") }
        } else {
            pass = ""
        }
    }

    return parseSmtpSettings({
        host: input.host,
        port: input.port,
        secure: input.secure,
        user: input.user,
        pass,
        fromName: input.fromName,
        from: input.from,
        rejectUnauthorized: input.rejectUnauthorized,
    }, t)
}

/** Returns the current SMTP configuration error message in the request locale, or null when mail delivery is ready. */
export async function smtpConfigurationError() {
    const { t } = await getServerTranslations()
    const config = await resolveSmtpConfig(t)
    return config.ok ? null : config.error
}

/** Formats an SMTP error for display, redacting the SMTP password and truncating to 300 characters. */
export function mailErrorMessage(error: unknown, pass?: string) {
    const message = error instanceof Error ? error.message : "Could not send the email."
    const redacted = pass && pass.length > 0 ? message.split(pass).join("******") : message
    return redacted.slice(0, 300)
}

/** Sends a single email using the provided SMTP settings and always closes the Nodemailer transport. */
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
            from: settings.fromName
                ? { name: settings.fromName, address: settings.fromAddress }
                : settings.fromAddress,
            to: message.to,
            subject: message.subject,
            text: message.text,
            html: message.html,
        })
    } finally {
        transport.close()
    }
}

/** Builds the SMTP test email, naming the server it went through; `source` says where the test was sent from. */
export function smtpTestMessage(settings: SmtpSettings, to: string, source: "admin" | "setup"): MailMessage {
    return {
        to,
        subject: "AevumFlow SMTP test",
        ...renderEmail({
            preheader: "AevumFlow can send email with these SMTP settings.",
            heading: "Email delivery works",
            paragraphs: [
                ["AevumFlow sent this test through ", { strong: `${settings.host}:${settings.port}` }, "."],
                ["Password resets, sign-in codes, and workspace invites will go out the same way."],
            ],
            reason: source === "setup"
                ? "You're getting this because a test email was sent during AevumFlow setup."
                : "You're getting this because an admin sent a test email from AevumFlow's email settings.",
        }),
    }
}

/** Resolves the active SMTP configuration and delivers `message`; throws if SMTP is disabled or misconfigured. */
export async function sendMail(message: MailMessage) {
    const config = await resolveSmtpConfig()
    if (!config.ok) {
        throw new Error(config.error)
    }

    await deliverMail(config.settings, message)
}
