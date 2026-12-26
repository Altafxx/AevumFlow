import { createHash } from "crypto"
import { revalidatePath } from "next/cache"
import { ROUTES } from "@/lib/routes"
import { getActor } from "@/lib/access"
import { appBaseUrl } from "@/lib/email-template"
import { getWorkspaceContext } from "@/lib/workspace"

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const NAME_MAX = 80

/** Wraps an error message in the `{ error }` shape returned by workspace actions. */
export function failure(error: string) {
    return { error }
}

/** Returns the SHA-256 hex digest stored in place of a raw invite token. */
export function hashToken(raw: string) {
    return createHash("sha256").update(raw).digest("hex")
}

/** Reports whether a value has the 64-character lowercase hex shape of a raw invite token. */
export function isRawToken(raw: string) {
    return /^[a-f0-9]{64}$/.test(raw)
}

/** Builds the absolute invite acceptance URL for a raw invite token. */
export function inviteLink(rawToken: string) {
    return `${appBaseUrl()}${ROUTES.invite(rawToken)}`
}

/** Revalidates the root layout so workspace-dependent pages and the navbar refresh. */
export function revalidateWorkspacePages() {
    revalidatePath("/", "layout")
}

/** Returns the signed-in actor with their current workspace context and role, or `null` when signed out or without a workspace. */
export async function currentWithRole() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context) return null
    return { actor: { ...actor, id: actor.id }, context, workspace: context.current }
}
