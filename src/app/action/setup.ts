"use server"
import { headers } from "next/headers"
import { takeActionSlot } from "@/lib/action-rate-limit"
import { viewerIp } from "@/lib/viewer-ip"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { getServerTranslations } from "@/lib/i18n/server"
import { Role } from "@/lib/permission-map"

import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:setup")
import { normalizeEmail } from "@/lib/email-verification"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { hasSuperAdmin } from "@/lib/setup"
import { isValidWorkerConcurrency, WORKER_CONCURRENCY_MAX, WORKER_CONCURRENCY_MIN } from "@/lib/worker-concurrency"
import { personalWorkspaceName } from "@/lib/workspace"
import { composeSmtpSettings, deliverMail, mailErrorMessage, smtpTestMessage } from "@/lib/smtp"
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
    const { t } = await getServerTranslations()
    if (await hasSuperAdmin()) {
        return { error: t("server.setup.complete") }
    }
    return null
}

/** Sends a test email during initial setup before a `SUPER_ADMIN` exists, using the submitted SMTP settings. */
export async function testSetupSmtp(input: SmtpInput & { to: string }) {
    const { t } = await getServerTranslations()
    const closed = await assertSetupOpen()
    if (closed) return closed
    if (!await takeActionSlot("setupSmtpTest", viewerIp(await headers()))) return { error: t("server.common.tooManyRequests") }

    const to = normalizeEmail(input.to || "")
    if (!to) return { error: t("server.common.enterValidRecipient") }

    const parsed = await composeSmtpSettings(smtpFields(input))
    if (!parsed.ok) return parsed

    let delivered = true
    try {
        await deliverMail(parsed.settings, smtpTestMessage(parsed.settings, to, "setup"))
    } catch (error) {
        // Connection errors name hosts and ports, so they stay in the server log and the reply is generic.
        delivered = false
        log.error("Setup SMTP test failed", { detail: mailErrorMessage(error, parsed.settings.pass) })
    }
    // No account exists yet during setup, so the event has no actor.
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.setup_smtp_test",
        actorId: null,
        targetType: "settings",
        metadata: { delivered },
    })
    if (!delivered) return { error: t("server.setup.smtpTestFailed") }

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
    const { t } = await getServerTranslations()
    const normalizedEmail = input.email.trim().toLowerCase()

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
        return { error: t("server.common.enterValidEmail") }
    }

    if (input.password.length < 8) {
        return { error: t("server.setup.passwordMin") }
    }

    if (!isHomeHoverPreview(input.homeHoverPreview)) {
        return { error: t("server.common.chooseHoverStyle") }
    }

    const concurrencyRange = t("server.common.workerCountRange", { min: WORKER_CONCURRENCY_MIN, max: WORKER_CONCURRENCY_MAX })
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
        return { error: t("server.common.emailAlreadyExists") }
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

    let createdId: string | null = null
    let workspaceId: string | null = null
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
            createdId = created.id
            const workspace = await tx.workspace.create({
                data: {
                    name: personalWorkspaceName(created),
                    ownerId: created.id,
                    members: { create: { userId: created.id, role: WorkspaceRole.OWNER } },
                },
                select: { id: true, name: true },
            })
            workspaceId = workspace.id

            await tx.siteSettings.upsert({
                where: { id: 1 },
                update: settings,
                create: { id: 1, ...settings },
            })
        })
    } catch (error) {
        if (error instanceof Error && error.message === "An admin account already exists") {
            return { error: t("server.setup.adminExists") }
        }
        throw error
    }

    if (createdId) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.setup_complete",
            actorId: createdId,
            workspaceId,
            metadata: { smtp: !input.skipSmtp },
        })
    }

    return { ok: true as const }
}
