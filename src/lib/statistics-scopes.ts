import type { StatisticsScope } from "@/components/admin/v1/types"
import { getActor } from "@/lib/access"
import { hasOwnStatistics, isStaffRole } from "@/lib/permission-map"
import { getWorkspaceContext } from "@/lib/workspace"
import { workspaceRoleHas } from "@/lib/workspace-roles"

/** The statistics pages the signed-in user can open, in nav order. */
export async function availableStatisticsScopes(): Promise<StatisticsScope[]> {
    const actor = await getActor()
    if (!actor.id) return []
    const context = await getWorkspaceContext(actor)
    const scopes: StatisticsScope[] = []
    if (hasOwnStatistics(actor.role)) scopes.push("personal")
    if (context && workspaceRoleHas(context.current.role, "STATISTICS_VIEW")) scopes.push("workspace")
    if (isStaffRole(actor.role)) scopes.push("admin")
    return scopes
}
