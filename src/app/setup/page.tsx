import { SetupForm } from "@/components/setup-form"
import { hasSuperAdmin } from "@/lib/setup"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView } from "@/lib/smtp"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Setup",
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
