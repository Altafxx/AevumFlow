"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { requireSuperAdmin } from "@/lib/admin-guards"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:settings")
import { normalizeEmail } from "@/lib/email-verification"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { isStaffRole } from "@/lib/permission-map"
import {
    DEFAULT_MAX_UPLOAD_SIZE_MB,
    getSiteSettings,
    isValidMaxUploadSizeMb,
    isValidWorkerConcurrency,
    MAX_UPLOAD_SIZE_MB_MAX,
    MAX_UPLOAD_SIZE_MB_MIN,
    WORKER_CONCURRENCY_MAX,
    WORKER_CONCURRENCY_MIN,
} from "@/lib/site-settings"
import { composeSmtpSettings, deliverMail, isSmtpEnabled, mailErrorMessage, smtpTestMessage } from "@/lib/smtp"

/** Returns the configured maximum video upload size in megabytes from site settings. */
export async function fetchMaxUploadSizeMb(): Promise<number> {
    const settings = await getSiteSettings()
    return settings.maxUploadSizeMb
}

/**
 * Staff-only action that validates and saves global site settings (auth/code flags, hover preview,
 * worker concurrency, and max upload size), then revalidates affected pages.
 */
export async function updateSiteSettings(input: {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency?: number
    thumbnailWorkerConcurrency?: number
    maxUploadSizeMb?: number
}) {
    const { t } = await getServerTranslations()
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) {
        return { error: t("server.settings.noPermission") }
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
    if (input.maxUploadSizeMb !== undefined && !isValidMaxUploadSizeMb(input.maxUploadSizeMb)) {
        return { error: t("server.settings.maxUploadRange", { min: MAX_UPLOAD_SIZE_MB_MIN, max: MAX_UPLOAD_SIZE_MB_MAX }) }
    }

    const before = await db.siteSettings.findUnique({ where: { id: 1 } })
    await db.siteSettings.upsert({
        where: { id: 1 },
        update: {
            requireEmailVerification: input.requireEmailVerification,
            requireApiKeyForPublic: input.requireApiKeyForPublic,
            requireEmailChangeCode: input.requireEmailChangeCode,
            requirePasswordChangeCode: input.requirePasswordChangeCode,
            homeHoverPreview: input.homeHoverPreview,
            ...(input.encodeWorkerConcurrency !== undefined ? { encodeWorkerConcurrency: input.encodeWorkerConcurrency } : {}),
            ...(input.thumbnailWorkerConcurrency !== undefined ? { thumbnailWorkerConcurrency: input.thumbnailWorkerConcurrency } : {}),
            ...(input.maxUploadSizeMb !== undefined ? { maxUploadSizeMb: input.maxUploadSizeMb } : {}),
        },
        create: {
            id: 1,
            requireEmailVerification: input.requireEmailVerification,
            requireApiKeyForPublic: input.requireApiKeyForPublic,
            requireEmailChangeCode: input.requireEmailChangeCode,
            requirePasswordChangeCode: input.requirePasswordChangeCode,
            homeHoverPreview: input.homeHoverPreview,
            encodeWorkerConcurrency: input.encodeWorkerConcurrency ?? WORKER_CONCURRENCY_MIN,
            thumbnailWorkerConcurrency: input.thumbnailWorkerConcurrency ?? WORKER_CONCURRENCY_MIN,
            maxUploadSizeMb: input.maxUploadSizeMb ?? DEFAULT_MAX_UPLOAD_SIZE_MB,
        },
    })

    const changed = SITE_SETTING_FIELDS.filter((field) => input[field] !== undefined && input[field] !== before?.[field])
    if (changed.length > 0) {
        await recordAuditLog({
            scope: AuditScope.ADMIN,
            action: "admin.settings_update",
            actorId: actor.id,
            targetType: "settings",
            metadata: { changed, values: Object.fromEntries(changed.map((field) => [field, input[field]])) },
        })
    }
    log.info("Site settings updated", { event: "settings.updated", actorId: actor.id })
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.login)
    revalidatePath(ROUTES.forgotPassword)
    revalidatePath(ROUTES.register)
    revalidatePath(ROUTES.settings)

    return { ok: true as const }
}

const SITE_SETTING_FIELDS = [
    "requireEmailVerification",
    "requireApiKeyForPublic",
    "requireEmailChangeCode",
    "requirePasswordChangeCode",
    "homeHoverPreview",
    "encodeWorkerConcurrency",
    "thumbnailWorkerConcurrency",
    "maxUploadSizeMb",
] as const

/** Ensures the caller is the signed-in super admin, the only role that may read or change SMTP settings. */
async function requireSmtpAdmin() {
    const { t } = await getServerTranslations()
    const actor = await requireSuperAdmin()
    if (!actor) return { error: t("server.settings.noPermission") }
    return { actor }
}

function smtpFields(input: {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}) {
    const port = Number(input.port)
    return {
        host: input.host,
        port,
        secure: input.secure,
        user: input.user,
        password: input.password,
        fromName: input.fromName,
        from: input.from,
        rejectUnauthorized: input.rejectUnauthorized,
    }
}

/** Super-admin-only action that validates and persists SMTP server configuration in site settings. */
export async function updateSmtpSettings(input: {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
}) {
    const staff = await requireSmtpAdmin()
    if ("error" in staff) return staff

    const parsed = await composeSmtpSettings(smtpFields(input))
    if (!parsed.ok) return parsed

    const data = {
        smtpHost: parsed.settings.host,
        smtpPort: parsed.settings.port,
        smtpSecure: parsed.settings.secure,
        smtpUser: parsed.settings.user ?? "",
        smtpPassword: parsed.settings.pass ?? "",
        smtpFrom: parsed.settings.fromAddress,
        smtpFromName: parsed.settings.fromName,
        smtpTlsRejectUnauthorized: parsed.settings.rejectUnauthorized,
    }

    const before = await db.siteSettings.findUnique({
        where: { id: 1 },
        select: { smtpHost: true, smtpPort: true, smtpUser: true, smtpPassword: true, smtpFrom: true, smtpFromName: true },
    })
    await db.siteSettings.upsert({
        where: { id: 1 },
        update: data,
        create: { id: 1, ...data },
    })
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.smtp_update",
        actorId: staff.actor.id,
        targetType: "settings",
        metadata: {
            host: data.smtpHost,
            port: data.smtpPort,
            hostChanged: before?.smtpHost !== data.smtpHost || before?.smtpPort !== data.smtpPort,
            passwordChanged: Boolean(before) && before?.smtpPassword !== data.smtpPassword,
            senderChanged: before?.smtpFrom !== data.smtpFrom || before?.smtpFromName !== data.smtpFromName,
        },
    })

    return { ok: true as const }
}

/** Super-admin-only action that toggles SMTP on or off without clearing saved server settings, and revalidates auth and settings pages. */
export async function setSmtpEnabled(enabled: boolean) {
    const staff = await requireSmtpAdmin()
    if ("error" in staff) return staff

    await db.siteSettings.upsert({
        where: { id: 1 },
        update: { smtpEnabled: enabled },
        create: { id: 1, smtpEnabled: enabled },
    })
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.smtp_toggle",
        actorId: staff.actor.id,
        targetType: "settings",
        metadata: { enabled: enabled === true },
    })

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.login)
    revalidatePath(ROUTES.forgotPassword)
    revalidatePath(ROUTES.register)
    revalidatePath(ROUTES.settings)

    return { ok: true as const }
}

/** Super-admin-only action that sends a test email using the provided SMTP settings; requires SMTP to be enabled. */
export async function sendSmtpTest(input: {
    host: string
    port: number
    secure: boolean
    user: string
    password: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
    to: string
}) {
    const { t } = await getServerTranslations()
    const staff = await requireSmtpAdmin()
    if ("error" in staff) return staff

    if (!await isSmtpEnabled()) {
        return { error: t("server.settings.turnSmtpOn") }
    }

    const to = normalizeEmail(input.to || "")
    if (!to) return { error: t("server.common.enterValidRecipient") }

    const parsed = await composeSmtpSettings(smtpFields(input))
    if (!parsed.ok) return parsed

    let failure: string | null = null
    try {
        await deliverMail(parsed.settings, smtpTestMessage(parsed.settings, to, "admin"))
    } catch (error) {
        failure = mailErrorMessage(error, parsed.settings.pass)
        log.error("SMTP test failed", { detail: failure })
    }
    await recordAuditLog({
        scope: AuditScope.ADMIN,
        action: "admin.smtp_test",
        actorId: staff.actor.id,
        metadata: { delivered: failure === null },
    })
    if (failure) return { error: failure }

    return { ok: true as const }
}
