import { fetchUsageStatistics } from "@/app/action/admin"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Statistics",
}

export default async function StatisticsPage() {
    const usage = await fetchUsageStatistics()

    return <StatisticsPanelV1 stats={usage.stats} actorRole={usage.actorRole} />
}
