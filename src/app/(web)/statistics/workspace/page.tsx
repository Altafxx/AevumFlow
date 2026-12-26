import { ROUTES } from "@/lib/routes"
import { StatisticsPanelV1 } from "@/components/admin/v1/statistics-panel"
import { availableStatisticsScopes } from "@/lib/statistics-scopes"
import { fetchWorkspaceUsageStatistics } from "@/lib/workspace-usage"
import { getServerTranslations } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Builds the localized page metadata for workspace statistics. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("workspace.stats.meta.workspaceTitle") }
}

/** Workspace statistics page for the current workspace's Owner and Admins; redirects others to `/statistics`. */
export default async function WorkspaceStatisticsPage() {
    const [usage, scopes] = await Promise.all([fetchWorkspaceUsageStatistics(), availableStatisticsScopes()])
    if (!usage) redirect(ROUTES.statistics)

    return (
        <StatisticsPanelV1
            stats={usage.stats}
            scope="workspace"
            scopes={scopes}
            workspaceName={usage.workspaceName}
        />
    )
}
