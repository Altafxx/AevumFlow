import { AccountSettings } from "@/components/account-settings"
import { getAccountSettings } from "@/lib/account-change"
import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Settings",
}

/** Account settings page for signed-in users; redirects unauthenticated visitors to `/login`. */
export default async function SettingsPage() {
    const settings = await getAccountSettings()
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.settings))

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <AccountSettings initial={settings} />
        </main>
    )
}
