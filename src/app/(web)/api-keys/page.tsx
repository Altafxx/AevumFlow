import { ApiKeysManager } from "@/components/api-keys-manager"
import { getActor } from "@/lib/access"
import { listApiKeysForUser } from "@/lib/api-key"
import { getServerTranslations } from "@/lib/i18n/server"
import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

/** Builds the localized page metadata for personal API keys. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("workspace.keys.meta.title") }
}

/** Personal API keys management page for signed-in users; redirects unauthenticated visitors to `/login`. */
export default async function ApiKeysPage() {
    const actor = await getActor()
    if (!actor.id) redirect(ROUTES.loginFrom(ROUTES.apiKeys))

    const keys = await listApiKeysForUser(actor.id)

    return (
        <main className="relative isolate mx-auto w-full max-w-5xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <ApiKeysManager initialKeys={keys} />
        </main>
    )
}
