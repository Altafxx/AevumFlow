"use server"
import { ROUTES } from "@/lib/routes"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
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
import { composeSmtpSettings, deliverMail, isSmtpEnabled, mailErrorMessage } from "@/lib/smtp"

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
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) {
        return { error: "You do not have permission to change these settings" }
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
    if (input.maxUploadSizeMb !== undefined && !isValidMaxUploadSizeMb(input.maxUploadSizeMb)) {
        return { error: `Max upload size must be between ${MAX_UPLOAD_SIZE_MB_MIN} and ${MAX_UPLOAD_SIZE_MB_MAX} MB` }
    }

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

    log.info("Site settings updated", { event: "settings.updated", actorId: actor.id })
    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.login)
    revalidatePath(ROUTES.forgotPassword)
    revalidatePath(ROUTES.register)
    revalidatePath(ROUTES.settings)

    return { ok: true as const }
}

/** Ensures the caller is a signed-in staff member, returning an error payload otherwise. */
async function requireStaff() {
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) {
        return { error: "You do not have permission to change these settings" as const }
    }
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

/** Staff-only action that validates and persists SMTP server configuration in site settings. */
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
    const staff = await requireStaff()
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

    await db.siteSettings.upsert({
        where: { id: 1 },
        update: data,
        create: { id: 1, ...data },
    })

    return { ok: true as const }
}

/** Staff-only action that toggles SMTP on or off without clearing saved server settings, and revalidates auth and settings pages. */
export async function setSmtpEnabled(enabled: boolean) {
    const staff = await requireStaff()
    if ("error" in staff) return staff

    await db.siteSettings.upsert({
        where: { id: 1 },
        update: { smtpEnabled: enabled },
        create: { id: 1, smtpEnabled: enabled },
    })

    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.login)
    revalidatePath(ROUTES.forgotPassword)
    revalidatePath(ROUTES.register)
    revalidatePath(ROUTES.settings)

    return { ok: true as const }
}

/** Staff-only action that sends a test email using the provided SMTP settings; requires SMTP to be enabled. */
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
    const staff = await requireStaff()
    if ("error" in staff) return staff

    if (!await isSmtpEnabled()) {
        return { error: "Turn SMTP on before sending a test email." }
    }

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
        log.error("SMTP test failed", { detail: mailErrorMessage(error, parsed.settings.pass) })
        return { error: mailErrorMessage(error, parsed.settings.pass) }
    }

    return { ok: true as const }
}
