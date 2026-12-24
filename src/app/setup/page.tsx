import { SetupForm } from "@/components/setup-form"
import { getServerTranslations } from "@/lib/i18n/server"
import { hasSuperAdmin } from "@/lib/setup"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView } from "@/lib/smtp"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Builds the `/setup` page metadata with a localized title. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("auth.setup.metaTitle") }
}

/** First-run setup page for creating the initial super admin and configuring SMTP/site settings; redirects to `/` once a super admin exists. */
export default async function SetupPage() {
    if (await hasSuperAdmin()) {
        redirect("/")
    }

    const [smtp, settings] = await Promise.all([
        getSmtpAdminView(),
        getSiteSettings(),
    ])

    return (
        <main className="flex min-h-screen items-start justify-center px-6 py-10">
            <SetupForm
                smtp={smtp}
                homeHoverPreview={settings.homeHoverPreview}
                encodeWorkerConcurrency={settings.encodeWorkerConcurrency}
                thumbnailWorkerConcurrency={settings.thumbnailWorkerConcurrency}
            />
        </main>
    )
}
