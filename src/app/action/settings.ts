"use server"
import { ROUTES } from "@/lib/routes"

import { revalidatePath } from "next/cache"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { normalizeEmail } from "@/lib/email-verification"
import { isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { isStaffRole } from "@/lib/permission-map"
import { composeSmtpSettings, deliverMail, isSmtpEnabled, mailErrorMessage } from "@/lib/smtp"

export async function updateSiteSettings(input: {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
}) {
    const actor = await getActor()
    if (!actor.id || !isStaffRole(actor.role)) {
        return { error: "You do not have permission to change these settings" }
    }

    if (!isHomeHoverPreview(input.homeHoverPreview)) {
        return { error: "Choose a hover style" }
    }

    await db.siteSettings.upsert({
        where: { id: 1 },
        update: {
            requireEmailVerification: input.requireEmailVerification,
            requireApiKeyForPublic: input.requireApiKeyForPublic,
            requireEmailChangeCode: input.requireEmailChangeCode,
            requirePasswordChangeCode: input.requirePasswordChangeCode,
            homeHoverPreview: input.homeHoverPreview,
        },
        create: {
            id: 1,
            requireEmailVerification: input.requireEmailVerification,
            requireApiKeyForPublic: input.requireApiKeyForPublic,
            requireEmailChangeCode: input.requireEmailChangeCode,
            requirePasswordChangeCode: input.requirePasswordChangeCode,
            homeHoverPreview: input.homeHoverPreview,
        },
    })

    revalidatePath(ROUTES.explore)
    revalidatePath(ROUTES.admin)
    revalidatePath(ROUTES.login)
    revalidatePath(ROUTES.forgotPassword)
    revalidatePath(ROUTES.register)
    revalidatePath(ROUTES.settings)

    return { ok: true as const }
}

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
        console.error("SMTP test failed:", mailErrorMessage(error, parsed.settings.pass))
        return { error: mailErrorMessage(error, parsed.settings.pass) }
    }

    return { ok: true as const }
}
