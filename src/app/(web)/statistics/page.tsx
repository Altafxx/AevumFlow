import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { fetchOwnUsageStatistics } from "@/lib/own-usage"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Statistics",
}

export default async function OwnStatisticsPage() {
    const stats = await fetchOwnUsageStatistics()
    if (!stats) redirect("/explore")

    return <StatisticsPanelV1 stats={stats} personal />
}
