import { fetchVideoQueue } from "@/app/action/admin-reads"
import { fetchAdminDirectory } from "@/app/action/admin-directory"
import { fetchAdminAuditLogs } from "@/app/action/audit-reads"
import { AdminPanelV1 } from "@/components/admin/v1"
import type { AdminTab } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { getSmtpAdminView, mailDeliveryAvailable } from "@/lib/smtp"
import { parseVideoSearch, videoSearchQuery } from "@/lib/video-search"

/**
 * Loads staff directory, site settings, SMTP config, and processing queue to render the admin panel for the requested tab.
 * The video search in `searchParams` applies to the Videos tab only.
 */
export async function AdminPageContent({
    tab,
    searchParams = {},
}: {
    tab: AdminTab
    searchParams?: Record<string, string | string[] | undefined>
}) {
    const videoSearch = tab === "videos" ? videoSearchQuery(parseVideoSearch(searchParams)) : ""
    const [admin, settings, smtp, mailAvailable, queue, auditResult] = await Promise.all([
        fetchAdminDirectory(videoSearch),
        getSiteSettings(),
        getSmtpAdminView(),
        mailDeliveryAvailable(),
        fetchVideoQueue(),
        fetchAdminAuditLogs(0, "ALL"),
    ])
    const auditLogs = "error" in auditResult ? { rows: [], total: 0, hasMore: false } : auditResult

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
            mailAvailable={mailAvailable}
            queue={queue}
            auditLogs={auditLogs}
            initialTab={tab}
            videoSearch={videoSearch}
        />
    )
}
