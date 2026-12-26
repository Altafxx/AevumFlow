"use server"

import { Prisma } from "@/generated/prisma/client"
import { hash } from "bcrypt"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { takeActionSlot } from "@/lib/action-rate-limit"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { createLogger } from "@/lib/logger"
import { viewerIp } from "@/lib/viewer-ip"

const log = createLogger("action:auth")
import {
    consumeVerificationToken,
    issueVerificationEmail,
    normalizeEmail,
} from "@/lib/email-verification"
import { getSiteSettings } from "@/lib/site-settings"
import { createPersonalWorkspace } from "@/lib/workspace"
import { smtpConfigurationError } from "@/lib/smtp"
import { ROUTES } from "@/lib/routes"
import { registerSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"

function logMailFailure(error: unknown) {
    log.error("Verification email failed", { err: error })
}

/**
 * Registers a new user account and creates their personal workspace.
 * When email verification is required, sends a verification email (rolling back the new user row if delivery fails) or re-sends for an unverified account.
 */
export async function registerUser(email: string, name: string, password: string) {
    const { t, locale } = await getServerTranslations()
    if (!await takeActionSlot("register", viewerIp(await headers()))) return { error: t("server.common.tooManyRequests") }
    const parsed = registerSchema.safeParse({ email, name, password })
    if (!parsed.success) return { error: zodError(parsed.error, locale) }
    const normalizedEmail = parsed.data.email
    const normalizedName = parsed.data.name

    const settings = await getSiteSettings()
    const existingUser = await db.user.findUnique({
        where: { email: normalizedEmail },
        select: { emailVerified: true },
    })

    if (existingUser && (!settings.requireEmailVerification || existingUser.emailVerified)) {
        return { error: t("server.common.emailAlreadyExists") }
    }

    if (!settings.requireEmailVerification) {
        let createdId: string
        try {
            const user = await db.user.create({
                data: {
                    email: normalizedEmail,
                    name: normalizedName,
                    hashedPassword: await hash(password, 12),
                    emailVerified: new Date(),
                },
            })
            createdId = user.id
            await recordAuditLog({
                scope: AuditScope.USER,
                action: "auth.register",
                actorId: user.id,
                actorLabel: normalizedEmail,
                targetType: "user",
                targetId: user.id,
                targetLabel: normalizedEmail,
            })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
                return { error: t("server.common.emailAlreadyExists") }
            }

            log.error("Account creation failed", { err: error })
            return { error: t("server.auth.createFailed") }
        }

        await createPersonalWorkspace(createdId, "registration").catch((error) => {
            log.error("Workspace creation failed", { err: error })
        })
        return { status: "created" as const }
    }

    if (existingUser) {
        const configError = await smtpConfigurationError()
        if (configError) return { error: configError }

        try {
            await issueVerificationEmail(normalizedEmail)
        } catch (error) {
            logMailFailure(error)
            return { error: t("server.auth.verificationSendFailed") }
        }

        return { status: "pending" as const, email: normalizedEmail }
    }

    const configError = await smtpConfigurationError()
    if (configError) {
        return { error: configError }
    }

    const hashedPassword = await hash(password, 12)
    let userId: string

    try {
        const user = await db.user.create({
            data: {
                email: normalizedEmail,
                name: normalizedName,
                hashedPassword,
            },
        })
        userId = user.id
        await recordAuditLog({
            scope: AuditScope.USER,
            action: "auth.register",
            actorId: user.id,
            actorLabel: normalizedEmail,
            targetType: "user",
            targetId: user.id,
            targetLabel: normalizedEmail,
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return { error: t("server.common.emailAlreadyExists") }
        }

        log.error("Account creation failed", { err: error })
        return { error: t("server.auth.createFailed") }
    }

    try {
        await issueVerificationEmail(normalizedEmail)
    } catch (error) {
        await db.user.delete({ where: { id: userId } }).catch(() => undefined)
        logMailFailure(error)
        return { error: t("server.auth.verificationSendFailed") }
    }

    await createPersonalWorkspace(userId, "registration").catch((error) => {
        log.error("Workspace creation failed", { err: error })
    })
    return { status: "pending" as const, email: normalizedEmail }
}

/** Re-sends a verification email for the given address when SMTP is configured, reporting whether the request was rate-limited. */
export async function resendVerificationEmail(email: string) {
    const { t } = await getServerTranslations()
    if (!await takeActionSlot("resendVerification", viewerIp(await headers()))) return { error: t("server.common.tooManyRequests") }
    const normalizedEmail = normalizeEmail(email || "")
    if (!normalizedEmail) {
        return { error: t("server.common.enterValidEmail") }
    }

    const configError = await smtpConfigurationError()
    if (configError) {
        return { error: configError }
    }

    try {
        const result = await issueVerificationEmail(normalizedEmail)
        if (result.sent) {
            await recordAuditLog({ scope: AuditScope.USER, action: "auth.verification_resend", actorId: result.userId })
        }
        return { throttled: result.reason === "throttled" }
    } catch (error) {
        logMailFailure(error)
        return { error: t("server.auth.verificationSendFailed") }
    }
}

/** Consumes the email verification token from form data and redirects to the verification status page. */
export async function confirmEmailVerification(formData: FormData) {
    const token = String(formData.get("token") ?? "")
    const result = await consumeVerificationToken(token)
    redirect(ROUTES.verifyEmailStatus(result))
}
