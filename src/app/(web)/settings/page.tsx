import { fetchUserAuditLogs } from "@/app/action/audit-reads"
import { AccountSettings } from "@/components/account-settings"
import { AuditTimeline } from "@/components/audit-timeline"
import { SettingsSection } from "@/components/settings-section"
import { getAccountSettings } from "@/lib/account-change"
import { AUDIT_LOG_RETENTION_DAYS } from "@/lib/audit-retention"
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
    const [settings, { t }, auditResult] = await Promise.all([
        getAccountSettings(),
        getServerTranslations(),
        fetchUserAuditLogs(0),
    ])
    if (!settings) redirect(ROUTES.loginFrom(ROUTES.settings))
    const auditLogs = "error" in auditResult ? { rows: [], total: 0, hasMore: false } : auditResult

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <AccountSettings initial={settings} />
            <SettingsSection
                title={t("audit.userTitle")}
                description={t("audit.userSubtitle", { days: AUDIT_LOG_RETENTION_DAYS })}
            >
                <AuditTimeline initialPage={auditLogs} loadMore={fetchUserAuditLogs} view="user" />
            </SettingsSection>
        </main>
    )
}
