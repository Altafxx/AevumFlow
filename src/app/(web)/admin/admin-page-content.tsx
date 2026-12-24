import { fetchVideoQueue } from "@/app/action/admin-reads"
import { fetchAdminDirectory } from "@/app/action/admin-directory"
import { AdminPanelV1 } from "@/components/admin/v1"
import type { AdminTab } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView } from "@/lib/smtp"

/** Loads staff directory, site settings, SMTP config, and processing queue to render the admin panel for the requested tab. */
export async function AdminPageContent({ tab }: { tab: AdminTab }) {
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
            maxUploadSizeMb={settings.maxUploadSizeMb}
            smtp={smtp}
            queue={queue}
            initialTab={tab}
        />
    )
}
