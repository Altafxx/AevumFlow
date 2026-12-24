import { ApiKeysManager } from "@/components/api-keys-manager"
import { getActor } from "@/lib/access"
import { listApiKeysForUser } from "@/lib/api-key"
import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
    title: "API keys",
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
