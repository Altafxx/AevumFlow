"use server"

import { Prisma } from "@prisma/client"
import { hash } from "bcrypt"
import { redirect } from "next/navigation"
import { db } from "@/lib/db-client"
import {
    consumeVerificationToken,
    issueVerificationEmail,
    normalizeEmail,
} from "@/lib/email-verification"
import { getSiteSettings } from "@/lib/site-settings"
import { smtpConfigurationError } from "@/lib/smtp"

const SEND_FAILURE = "Could not send the verification email. Check the SMTP settings and try again."

function logMailFailure(error: unknown) {
    console.error("verification email failed:", error instanceof Error ? error.message : error)
}

export async function registerUser(email: string, name: string, password: string) {
    const normalizedEmail = normalizeEmail(email || "")
    const normalizedName = name?.trim() ?? ""

    if (!normalizedEmail) {
        return { error: "Enter a valid email" }
    }

    if (!normalizedName) {
        return { error: "Enter a name" }
    }

    if (normalizedName.length > 80) {
        return { error: "Name must be 80 characters or less" }
    }

    if (!password) {
        return { error: "Enter a password" }
    }

    const settings = await getSiteSettings()
    const existingUser = await db.user.findUnique({
        where: { email: normalizedEmail },
        select: { emailVerified: true },
    })

    if (existingUser && (!settings.requireEmailVerification || existingUser.emailVerified)) {
        return { error: "Email already exists" }
    }

    if (!settings.requireEmailVerification) {
        try {
            await db.user.create({
                data: {
                    email: normalizedEmail,
                    name: normalizedName,
                    hashedPassword: await hash(password, 12),
                    emailVerified: new Date(),
                },
            })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
                return { error: "Email already exists" }
            }

            console.error("account creation failed:", error instanceof Error ? error.message : error)
            return { error: "Could not create the account" }
        }

        return { status: "created" as const }
    }

    if (existingUser) {
        const configError = await smtpConfigurationError()
        if (configError) return { error: configError }

        try {
            await issueVerificationEmail(normalizedEmail)
        } catch (error) {
            logMailFailure(error)
            return { error: SEND_FAILURE }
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
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return { error: "Email already exists" }
        }

        console.error("account creation failed:", error instanceof Error ? error.message : error)
        return { error: "Could not create the account" }
    }

    try {
        await issueVerificationEmail(normalizedEmail)
    } catch (error) {
        await db.user.delete({ where: { id: userId } }).catch(() => undefined)
        logMailFailure(error)
        return { error: SEND_FAILURE }
    }

    return { status: "pending" as const, email: normalizedEmail }
}

export async function resendVerificationEmail(email: string) {
    const normalizedEmail = normalizeEmail(email || "")
    if (!normalizedEmail) {
        return { error: "Enter a valid email" }
    }

    const configError = await smtpConfigurationError()
    if (configError) {
        return { error: configError }
    }

    try {
        const result = await issueVerificationEmail(normalizedEmail)
        return { throttled: result.reason === "throttled" }
    } catch (error) {
        logMailFailure(error)
        return { error: SEND_FAILURE }
    }
}

export async function confirmEmailVerification(formData: FormData) {
    const token = String(formData.get("token") ?? "")
    const result = await consumeVerificationToken(token)
    redirect(`/verify-email?status=${result}`)
}
