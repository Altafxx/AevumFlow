import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db-client"
import { getServerTranslations } from "@/lib/i18n/server"
import { accountNameSchema, fullNameFromParts, usernameSchema, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import {
    signedInUser,
    USERNAME_CHANGE_COOLDOWN_MS,
    USERNAME_HOLD_MS,
    type Result,
} from "@/lib/account-change/codes"
import { accountSettingsFor, fail } from "@/lib/account-change/settings"

/** Validates and updates the signed-in user's name parts, derived full display name, and optional date of birth. */
export async function updateAccountProfileDetails(input: {
    firstName: string
    middleName?: string
    lastName: string
    dateOfBirth?: string
}): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInProfile") }

    const parsed = userProfileDetailsSchema.safeParse(input)
    if (!parsed.success) return fail(user.id, zodError(parsed.error, locale))

    const { firstName, middleName, lastName, dateOfBirth } = parsed.data
    const fullName = fullNameFromParts({ firstName, middleName, lastName })

    await db.user.update({
        where: { id: user.id },
        data: {
            firstName,
            middleName: middleName || null,
            lastName,
            name: fullName,
            dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`) : null,
        },
    })

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
}

/**
 * Changes the signed-in user's username, enforcing a 24-hour change cooldown, uniqueness,
 * and a 7-day hold (`previousUsername`) on recently released usernames.
 */
export async function updateAccountUsername(rawUsername: string): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInUsername") }

    const parsed = usernameSchema.safeParse(rawUsername)
    if (!parsed.success) return fail(user.id, zodError(parsed.error, locale))

    const next = parsed.data
    if (next === user.username) {
        const settings = await accountSettingsFor(user.id)
        return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
    }

    const now = new Date()
    if (user.usernameChangedAt && now.getTime() - user.usernameChangedAt.getTime() < USERNAME_CHANGE_COOLDOWN_MS) {
        return fail(user.id, t("server.accountChange.usernameCooldown"))
    }

    const existing = await db.user.findUnique({ where: { username: next }, select: { id: true } })
    if (existing && existing.id !== user.id) {
        return fail(user.id, t("server.accountChange.usernameTaken"))
    }

    const held = await db.previousUsername.findUnique({
        where: { username: next },
        select: { userId: true, releasedAt: true },
    })
    if (held && held.userId !== user.id && held.releasedAt > now) {
        return fail(user.id, t("server.accountChange.usernameHeld"))
    }

    try {
        await db.$transaction([
            db.previousUsername.deleteMany({ where: { username: next } }),
            db.previousUsername.upsert({
                where: { username: user.username },
                create: {
                    username: user.username,
                    userId: user.id,
                    releasedAt: new Date(now.getTime() + USERNAME_HOLD_MS),
                },
                update: {
                    userId: user.id,
                    releasedAt: new Date(now.getTime() + USERNAME_HOLD_MS),
                },
            }),
            db.user.update({
                where: { id: user.id },
                data: {
                    username: next,
                    usernameChangedAt: now,
                },
            }),
        ])
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return fail(user.id, t("server.accountChange.usernameTaken"))
        }
        throw error
    }

    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.common.accountNotFound") }
}

/** Validates and updates the signed-in user's display name. */
export async function updateAccountName(name: string): Promise<Result> {
    const { t, locale } = await getServerTranslations()
    const user = await signedInUser()
    if (!user) return { error: t("server.accountChange.signInChange") }

    const parsedName = accountNameSchema.safeParse(name)
    if (!parsedName.success) return fail(user.id, zodError(parsedName.error, locale))
    const nextName = parsedName.data

    await db.user.update({ where: { id: user.id }, data: { name: nextName } })
    const settings = await accountSettingsFor(user.id)
    return settings ? { ok: true, settings } : { error: t("server.accountChange.nameUpdateFailed") }
}
