import { AccountSettings } from "@/components/account-settings"
import { getAccountSettings } from "@/lib/account-change"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Settings",
}

export default async function SettingsPage() {
    const settings = await getAccountSettings()
    if (!settings) redirect("/login?from=/settings")

    return (
        <main className="flex flex-col min-h-screen py-24 px-4">
            <div className="max-w-2xl mx-auto w-full">
                <AccountSettings initial={settings} />
            </div>
        </main>
    )
}
