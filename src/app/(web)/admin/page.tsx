import { fetchAdminDirectory, fetchVideoQueue } from "@/app/action/admin"
import { AdminPanelV1 } from "@/components/admin/v1"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView } from "@/lib/smtp"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

export default async function AdminPage() {
    const [admin, settings, smtp, queue] = await Promise.all([
        fetchAdminDirectory(),
        getSiteSettings(),
        getSmtpAdminView(),
        fetchVideoQueue(),
    ])

    return (
        <AdminPanelV1
            directory={admin.directory}
            actorRole={admin.actorRole}
            requireEmailVerification={settings.requireEmailVerification}
            requireApiKeyForPublic={settings.requireApiKeyForPublic}
            requireEmailChangeCode={settings.requireEmailChangeCode}
            requirePasswordChangeCode={settings.requirePasswordChangeCode}
            homeHoverPreview={settings.homeHoverPreview}
            encodeWorkerConcurrency={settings.encodeWorkerConcurrency}
            thumbnailWorkerConcurrency={settings.thumbnailWorkerConcurrency}
            smtp={smtp}
            queue={queue}
        />
    )
}
