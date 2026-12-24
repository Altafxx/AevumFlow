import { AccountSettings } from "@/components/account-settings"
import { getAccountSettings } from "@/lib/account-change"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Builds the Settings page metadata with a title in the visitor's locale. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("settings.title") }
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
