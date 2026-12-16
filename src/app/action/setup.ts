"use server"

import { db } from "@/lib/db-client"
import { hasSuperAdmin } from "@/lib/setup"
import { hash } from "bcrypt"

export async function createInitialAdmin(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase()

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
        return { error: "Enter a valid email" }
    }

    if (password.length < 8) {
        return { error: "Password must be at least 8 characters" }
    }

    if (await hasSuperAdmin()) {
        return { error: "An admin account already exists" }
    }

    const existing = await db.user.findUnique({
        where: { email: normalizedEmail },
    })

    if (existing) {
        return { error: "Email already exists" }
    }

    const hashedPassword = await hash(password, 12)
    const name = normalizedEmail.split("@")[0]

    await db.$transaction(async (tx) => {
        const admin = await tx.user.findFirst({
            where: { role: "SUPER_ADMIN" },
            select: { id: true },
        })

        if (admin) {
            throw new Error("An admin account already exists")
        }

        await tx.user.create({
            data: {
                email: normalizedEmail,
                name,
                hashedPassword,
                role: "SUPER_ADMIN",
                // The first account is created by the person installing the app,
                // before SMTP is necessarily available.
                emailVerified: new Date(),
            },
        })
    })

    return { ok: true as const }
}
