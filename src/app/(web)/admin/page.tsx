import { fetchAdminDirectory } from "@/app/action/admin"
import { AdminPanelV1 } from "@/components/admin/v1"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView } from "@/lib/smtp"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

export default async function AdminPage() {
    const [directory, settings, smtp] = await Promise.all([
        fetchAdminDirectory(),
        getSiteSettings(),
        getSmtpAdminView(),
    ])

    return (
        <AdminPanelV1
            directory={directory}
            requireEmailVerification={settings.requireEmailVerification}
            requireApiKeyForPublic={settings.requireApiKeyForPublic}
            homeHoverPreview={settings.homeHoverPreview}
            smtp={smtp}
        />
    )
}
