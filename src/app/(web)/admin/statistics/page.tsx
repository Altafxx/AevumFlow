import { fetchUsageStatistics } from "@/app/action/admin-reads"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { availableStatisticsScopes } from "@/lib/statistics-scopes"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Metadata } from "next"

export const dynamic = "force-dynamic"

/** Builds the localized page metadata for staff-wide statistics. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("workspace.stats.meta.title") }
}

/** Staff-wide statistics page at `/admin/statistics` showing usage across all users and workspaces. */
export default async function StatisticsPage() {
    const usage = await fetchUsageStatistics()
    const scopes = await availableStatisticsScopes()

    return <StatisticsPanelV1 stats={usage.stats} scope="admin" scopes={scopes} actorRole={usage.actorRole} />
}
