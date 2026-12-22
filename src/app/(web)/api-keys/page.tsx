import { ApiKeysManager } from "@/components/api-keys-manager"
import { getActor } from "@/lib/access"
import { listApiKeysForUser } from "@/lib/api-key"
import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
    title: "API keys",
}

export default async function ApiKeysPage() {
    const actor = await getActor()
    if (!actor.id) redirect(ROUTES.loginFrom(ROUTES.apiKeys))

    const keys = await listApiKeysForUser(actor.id)

    return (
        <main className="flex flex-col min-h-screen py-24 px-4">
            <div className="max-w-3xl mx-auto w-full">
                <ApiKeysManager initialKeys={keys} />
            </div>
        </main>
    )
}
