"use client"

import { MostWatchedChart, StorageMeter, UploadsChart } from "@/components/statistics-charts"
import { useI18n } from "@/components/i18n-provider"
import { formatBytes } from "./format"
import { StatisticsHeader } from "./statistics-header"
import { summarizeUsage } from "./statistics-helpers"
import { StatisticsTabs } from "./statistics-tabs"
import { TotalsStrip } from "./totals-strip"
import { Role, isSuperAdminRole } from "@/lib/permission-map"
import type { StatisticsScope, UsageStatistics } from "./types"

/** Renders the shared statistics dashboard for `/statistics`, `/statistics/workspace`, and `/admin/statistics` with scope switcher, charts, storage meter, and tabbed resource tables. */
export function StatisticsPanelV1({
    stats,
    scope,
    scopes = [],
    workspaceName,
    actorRole = Role.VIEWER,
}: {
    stats: UsageStatistics
    scope: StatisticsScope
    /** Statistics pages this user can switch between. */
    scopes?: StatisticsScope[]
    /** The workspace shown on workspace statistics. */
    workspaceName?: string
    actorRole?: Role
}) {
    const { t, locale } = useI18n()
    const isAdmin = scope === "admin"
    const isWorkspace = scope === "workspace"
    const showApiKeys = !isWorkspace
    const canDisableKeys = isAdmin && isSuperAdminRole(actorRole)

    const { views, storage, trashedBytes, activeVideos, uses, uploadTimes } = summarizeUsage(stats)

    const baseStorageDetail = t(`workspace.stats.storageDetail.${scope}` as const)
    const storageDetail = trashedBytes > 0
        ? `${baseStorageDetail} ${t("workspace.stats.storageDetail.trash", { size: formatBytes(trashedBytes) })}`
        : baseStorageDetail

    const totals = [
        {
            label: t("workspace.stats.views"),
            value: views.toLocaleString(locale),
            detail: t("workspace.stats.viewsDetail"),
        },
        {
            label: t("workspace.stats.storage"),
            value: formatBytes(storage),
            detail: storageDetail,
        },
        {
            label: t("workspace.stats.videos"),
            value: stats.videos.length.toLocaleString(locale),
            detail: t(stats.folders.length === 1 ? "workspace.stats.foldersDetail.one" : "workspace.stats.foldersDetail.other", { count: stats.folders.length.toLocaleString(locale) }),
        },
        showApiKeys
            ? {
                label: t("workspace.stats.apiKeyUses"),
                value: uses.toLocaleString(locale),
                detail: t("workspace.stats.apiKeyUsesDetail"),
            }
            : {
                label: t("workspace.stats.members"),
                value: stats.accounts.length.toLocaleString(locale),
                detail: t("workspace.stats.membersDetail"),
            },
    ]

    const storageEntries = isWorkspace
        ? activeVideos.map((video) => ({ label: video.folderName ?? t("workspace.stats.notInFolder"), bytes: video.storageBytes }))
        : activeVideos.map((video) => ({ label: video.workspaceName, bytes: video.storageBytes }))

    return (
        <main className="relative isolate mx-auto flex w-full max-w-7xl flex-col gap-12 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <StatisticsHeader scope={scope} scopes={scopes} workspaceName={workspaceName} />

            <TotalsStrip totals={totals} />

            <div className="grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-2">
                <UploadsChart createdAt={uploadTimes} />
                <MostWatchedChart videos={stats.videos} />
            </div>

            <StorageMeter
                title={t("workspace.stats.storageTitle")}
                entries={storageEntries}
                groupLabel={isWorkspace ? t("workspace.stats.group.folder") : t("workspace.stats.group.workspace")}
                trashedBytes={trashedBytes}
            />

            <StatisticsTabs stats={stats} scope={scope} canDisableKeys={canDisableKeys} />
        </main>
    )
}
