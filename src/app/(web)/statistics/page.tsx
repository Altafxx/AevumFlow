import { ROUTES } from "@/lib/routes"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { fetchOwnUsageStatistics } from "@/lib/own-usage"
import { availableStatisticsScopes } from "@/lib/statistics-scopes"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Statistics",
}

/** Personal statistics page showing the signed-in user's videos, folders, storage, views, and API keys; redirects guests to `/explore`. */
export default async function OwnStatisticsPage() {
    const [stats, scopes] = await Promise.all([fetchOwnUsageStatistics(), availableStatisticsScopes()])
    if (!stats) redirect(ROUTES.explore)

    return <StatisticsPanelV1 stats={stats} scope="personal" scopes={scopes} />
}
