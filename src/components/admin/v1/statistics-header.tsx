"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { cn } from "@/lib/utils"
import { useI18n } from "@/components/i18n-provider"
import type { StatisticsScope } from "./types"

const SCOPE_LINKS: Record<StatisticsScope, string> = {
    personal: ROUTES.statistics,
    workspace: ROUTES.workspaceStatistics,
    admin: ROUTES.adminStatistics,
}

/** Renders the statistics title, scope description, and the Personal/Workspace/Admin switch when more than one scope is available. */
export function StatisticsHeader({
    scope,
    scopes,
    workspaceName,
}: {
    scope: StatisticsScope
    scopes: StatisticsScope[]
    workspaceName?: string
}) {
    const { t } = useI18n()
    const isWorkspace = scope === "workspace"
    const description = {
        personal: t("workspace.stats.description.personal"),
        workspace: t("workspace.stats.description.workspace", { workspace: workspaceName ?? t("workspace.stats.thisWorkspace") }),
        admin: t("workspace.stats.description.admin"),
    }[scope]

    return (
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                    {isWorkspace && workspaceName ? t("workspace.stats.titleFor", { workspace: workspaceName }) : t("workspace.stats.title")}
                </h1>
                <p className="mt-2 max-w-[65ch] text-muted-foreground">{description}</p>
            </div>
            {scopes.length > 1 ? (
                <nav aria-label={t("workspace.stats.title")} className="inline-flex w-fit rounded-lg bg-muted p-1">
                    {scopes.map((item) => (
                        <Link
                            key={item}
                            href={SCOPE_LINKS[item]}
                            aria-current={item === scope ? "page" : undefined}
                            className={cn(
                                "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                                item === scope && "bg-background text-foreground shadow-sm",
                            )}
                        >
                            {t(`workspace.stats.scope.${item}` as const)}
                        </Link>
                    ))}
                </nav>
            ) : null}
        </header>
    )
}
