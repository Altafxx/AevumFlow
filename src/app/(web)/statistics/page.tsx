import { ROUTES } from "@/lib/routes"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { fetchOwnUsageStatistics } from "@/lib/own-usage"
import { availableStatisticsScopes } from "@/lib/statistics-scopes"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Builds the localized page metadata for personal statistics. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("workspace.stats.meta.title") }
}

/** Personal statistics page showing the signed-in user's videos, folders, storage, views, and API keys; redirects guests to `/explore`. */
export default async function OwnStatisticsPage() {
    const [stats, scopes] = await Promise.all([fetchOwnUsageStatistics(), availableStatisticsScopes()])
    if (!stats) redirect(ROUTES.explore)

    return <StatisticsPanelV1 stats={stats} scope="personal" scopes={scopes} />
}
