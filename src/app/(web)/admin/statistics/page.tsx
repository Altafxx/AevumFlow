import { fetchUsageStatistics } from "@/app/action/admin"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { availableStatisticsScopes } from "@/lib/statistics-scopes"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Statistics",
}

export default async function StatisticsPage() {
    const usage = await fetchUsageStatistics()
    const scopes = await availableStatisticsScopes()

    return <StatisticsPanelV1 stats={usage.stats} scope="admin" scopes={scopes} actorRole={usage.actorRole} />
}
