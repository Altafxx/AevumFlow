"use client"

import { Building2, Folder, UserRound, Video } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useI18n } from "@/components/i18n-provider"
import { ApiKeysTableV1 } from "./api-keys-table"
import { ResourceTableV1, TableSection } from "./resource-table"
import { useAccountColumns, useFolderColumns, useVideoColumns, useWorkspaceColumns } from "./statistics-columns"
import type { StatisticsScope, UsageStatistics } from "./types"

/** Renders the statistics resource tabs (workspaces, videos, folders, accounts or members, API keys) visible for the scope. */
export function StatisticsTabs({
    stats,
    scope,
    canDisableKeys,
}: {
    stats: UsageStatistics
    scope: StatisticsScope
    canDisableKeys: boolean
}) {
    const { t } = useI18n()
    const isAdmin = scope === "admin"
    const isWorkspace = scope === "workspace"
    const showAccounts = isAdmin || isWorkspace
    const showApiKeys = !isWorkspace
    const videoColumns = useVideoColumns(scope)
    const folderColumns = useFolderColumns(scope)
    const accountColumns = useAccountColumns(isWorkspace)
    const workspaceColumns = useWorkspaceColumns()

    return (
        <Tabs defaultValue={isAdmin ? "workspaces" : "videos"} className="border-t pt-10">
            <TabsList>
                {isAdmin ? (
                    <TabsTrigger value="workspaces" className="gap-2">
                        {t("workspace.stats.tab.workspaces")}
                        <Badge variant="secondary">{stats.workspaces.length}</Badge>
                    </TabsTrigger>
                ) : null}
                <TabsTrigger value="videos" className="gap-2">
                    {t("workspace.stats.tab.videos")}
                    <Badge variant="secondary">{stats.videos.length}</Badge>
                </TabsTrigger>
                <TabsTrigger value="folders" className="gap-2">
                    {t("workspace.stats.tab.folders")}
                    <Badge variant="secondary">{stats.folders.length}</Badge>
                </TabsTrigger>
                {showAccounts ? (
                    <TabsTrigger value="accounts" className="gap-2">
                        {isWorkspace ? t("workspace.stats.tab.members") : t("workspace.stats.tab.accounts")}
                        <Badge variant="secondary">{stats.accounts.length}</Badge>
                    </TabsTrigger>
                ) : null}
                {showApiKeys ? (
                    <TabsTrigger value="api-keys" className="gap-2">
                        {t("workspace.stats.tab.apiKeys")}
                        <Badge variant="secondary">{stats.apiKeys.length}</Badge>
                    </TabsTrigger>
                ) : null}
            </TabsList>

            {isAdmin ? (
                <TabsContent value="workspaces" className="mt-4">
                    <TableSection description={t("workspace.stats.workspacesDescription")}>
                        <ResourceTableV1
                            rows={stats.workspaces}
                            getRowKey={(workspace) => workspace.id}
                            initialSorting={[{ id: "storage", desc: true }]}
                            empty={{
                                title: t("workspace.stats.empty.workspacesTitle"),
                                description: t("workspace.stats.empty.workspacesBody"),
                                icon: Building2,
                            }}
                            columns={workspaceColumns}
                        />
                    </TableSection>
                </TabsContent>
            ) : null}

            <TabsContent value="videos" className="mt-4">
                <TableSection description={t("workspace.stats.videosDescription")}>
                    <ResourceTableV1
                        rows={stats.videos}
                        getRowKey={(video) => video.id}
                        initialSorting={[{ id: "views", desc: true }]}
                        empty={{
                            title: t("workspace.stats.empty.videosTitle"),
                            description: t("workspace.stats.empty.videosBody"),
                            icon: Video,
                        }}
                        columns={videoColumns}
                    />
                </TableSection>
            </TabsContent>

            <TabsContent value="folders" className="mt-4">
                <TableSection description={t("workspace.stats.foldersDescription")}>
                    <ResourceTableV1
                        rows={stats.folders}
                        getRowKey={(folder) => folder.id}
                        initialSorting={[{ id: "storage", desc: true }]}
                        empty={{
                            title: t("workspace.stats.empty.foldersTitle"),
                            description: t("workspace.stats.empty.foldersBody"),
                            icon: Folder,
                        }}
                        columns={folderColumns}
                    />
                </TableSection>
            </TabsContent>

            {showAccounts ? (
                <TabsContent value="accounts" className="mt-4">
                    <TableSection
                        description={isWorkspace
                            ? t("workspace.stats.membersDescription")
                            : t("workspace.stats.accountsDescription")}
                    >
                        <ResourceTableV1
                            rows={stats.accounts}
                            getRowKey={(account) => account.id}
                            initialSorting={[{ id: "storage", desc: true }]}
                            empty={{
                                title: isWorkspace ? t("workspace.stats.empty.membersTitle") : t("workspace.stats.empty.accountsTitle"),
                                description: isWorkspace
                                    ? t("workspace.stats.empty.membersBody")
                                    : t("workspace.stats.empty.accountsBody"),
                                icon: UserRound,
                            }}
                            columns={accountColumns}
                        />
                    </TableSection>
                </TabsContent>
            ) : null}

            {showApiKeys ? (
                <TabsContent value="api-keys" className="mt-4">
                    <TableSection
                        description={canDisableKeys
                            ? t("workspace.stats.apiKeysDisableDescription")
                            : t("workspace.stats.apiKeysDescription")}
                    >
                        <ApiKeysTableV1 apiKeys={stats.apiKeys} canDisable={canDisableKeys} />
                    </TableSection>
                </TabsContent>
            ) : null}
        </Tabs>
    )
}
