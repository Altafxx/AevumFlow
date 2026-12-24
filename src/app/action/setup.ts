"use server"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { Role } from "@/lib/permission-map"

import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:setup")
import { normalizeEmail } from "@/lib/email-verification"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { hasSuperAdmin } from "@/lib/setup"
import { isValidWorkerConcurrency, WORKER_CONCURRENCY_MAX, WORKER_CONCURRENCY_MIN } from "@/lib/worker-concurrency"
import { personalWorkspaceName } from "@/lib/workspace"
import { composeSmtpSettings, deliverMail, mailErrorMessage } from "@/lib/smtp"
import { hash } from "bcrypt"

type SmtpInput = {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}

function smtpFields(input: SmtpInput) {
    return {
        host: input.host,
        port: Number(input.port),
        secure: input.secure,
        user: input.user,
        password: input.password,
        fromName: input.fromName,
        from: input.from,
        rejectUnauthorized: input.rejectUnauthorized,
    }
}

/** Returns an error payload if initial setup is already complete (a `SUPER_ADMIN` exists). */
async function assertSetupOpen() {
    if (await hasSuperAdmin()) {
        return { error: "Setup is already complete" as const }
    }
    return null
}

/** Sends a test email during initial setup before a `SUPER_ADMIN` exists, using the submitted SMTP settings. */
export async function testSetupSmtp(input: SmtpInput & { to: string }) {
    const closed = await assertSetupOpen()
    if (closed) return closed

    const to = normalizeEmail(input.to || "")
    if (!to) return { error: "Enter a valid recipient email" }

    const parsed = await composeSmtpSettings(smtpFields(input))
    if (!parsed.ok) return parsed

    try {
        await deliverMail(parsed.settings, {
            to,
            subject: "AevumFlow SMTP test",
            text: "This message confirms that AevumFlow can send mail with the current SMTP settings.",
            html: "<p>This message confirms that AevumFlow can send mail with the current SMTP settings.</p>",
        })
    } catch (error) {
        log.error("Setup SMTP test failed", { detail: mailErrorMessage(error, parsed.settings.pass) })
        return { error: mailErrorMessage(error, parsed.settings.pass) }
    }

    return { ok: true as const }
}

/**
 * Completes initial setup by atomically creating the sole `SUPER_ADMIN` account, its personal workspace,
 * and initial site/SMTP settings. Rejects if a `SUPER_ADMIN` already exists.
 */
export async function createInitialAdmin(input: {
    email: string
    password: string
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency?: number
    thumbnailWorkerConcurrency?: number
    skipSmtp: boolean
    smtp: SmtpInput
}) {
    const normalizedEmail = input.email.trim().toLowerCase()

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
        return { error: "Enter a valid email" }
    }

    if (input.password.length < 8) {
        return { error: "Password must be at least 8 characters" }
    }

    if (!isHomeHoverPreview(input.homeHoverPreview)) {
        return { error: "Choose a hover style" }
    }

    const concurrencyRange = `Worker count must be between ${WORKER_CONCURRENCY_MIN} and ${WORKER_CONCURRENCY_MAX}`
    if (input.encodeWorkerConcurrency !== undefined && !isValidWorkerConcurrency(input.encodeWorkerConcurrency)) {
        return { error: concurrencyRange }
    }
    if (input.thumbnailWorkerConcurrency !== undefined && !isValidWorkerConcurrency(input.thumbnailWorkerConcurrency)) {
        return { error: concurrencyRange }
    }

    const closed = await assertSetupOpen()
    if (closed) return closed

    const existing = await db.user.findUnique({
        where: { email: normalizedEmail },
    })

    if (existing) {
        return { error: "Email already exists" }
    }

    const hashedPassword = await hash(input.password, 12)
    const name = normalizedEmail.split("@")[0]
    const settings: {
        homeHoverPreview: HomeHoverPreview
        requireEmailVerification: false
        encodeWorkerConcurrency?: number
        thumbnailWorkerConcurrency?: number
        smtpHost?: string
        smtpPort?: number
        smtpSecure?: boolean
        smtpUser?: string
        smtpPassword?: string
        smtpFrom?: string
        smtpFromName?: string
        smtpTlsRejectUnauthorized?: boolean
    } = {
        homeHoverPreview: input.homeHoverPreview,
        requireEmailVerification: false,
        ...(input.encodeWorkerConcurrency !== undefined ? { encodeWorkerConcurrency: input.encodeWorkerConcurrency } : {}),
        ...(input.thumbnailWorkerConcurrency !== undefined ? { thumbnailWorkerConcurrency: input.thumbnailWorkerConcurrency } : {}),
    }

    if (!input.skipSmtp) {
        const parsed = await composeSmtpSettings(smtpFields(input.smtp))
        if (!parsed.ok) return parsed
        settings.smtpHost = parsed.settings.host
        settings.smtpPort = parsed.settings.port
        settings.smtpSecure = parsed.settings.secure
        settings.smtpUser = parsed.settings.user ?? ""
        settings.smtpPassword = parsed.settings.pass ?? ""
        settings.smtpFrom = parsed.settings.fromAddress
        settings.smtpFromName = parsed.settings.fromName
        settings.smtpTlsRejectUnauthorized = parsed.settings.rejectUnauthorized
    }

    try {
        await db.$transaction(async (tx) => {
            const admin = await tx.user.findFirst({
                where: { role: Role.SUPER_ADMIN },
                select: { id: true },
            })

            if (admin) {
                throw new Error("An admin account already exists")
            }

            const created = await tx.user.create({
                data: {
                    email: normalizedEmail,
                    name,
                    hashedPassword,
                    role: Role.SUPER_ADMIN,
                    emailVerified: new Date(),
                },
            })
            await tx.workspace.create({
                data: {
                    name: personalWorkspaceName(created),
                    ownerId: created.id,
                    members: { create: { userId: created.id, role: WorkspaceRole.OWNER } },
                },
            })

            await tx.siteSettings.upsert({
                where: { id: 1 },
                update: settings,
                create: { id: 1, ...settings },
            })
        })
    } catch (error) {
        if (error instanceof Error && error.message === "An admin account already exists") {
            return { error: error.message }
        }
        throw error
    }

    return { ok: true as const }
}
