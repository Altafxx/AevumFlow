"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { Building2, Folder, UserRound, Video } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MostWatchedChart, StorageMeter, UploadsChart } from "@/components/statistics-charts"
import { cn } from "@/lib/utils"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { useI18n } from "@/components/i18n-provider"
import { ApiKeysTableV1 } from "./api-keys-table"
import { displayName, formatBytes } from "./format"
import { ResourceTableV1, TableSection, type ResourceColumn } from "./resource-table"
import { TotalsStrip } from "./totals-strip"
import { Role, isSuperAdminRole } from "@/lib/permission-map"
import type { StatisticsScope, UsageAccount, UsageFolder, UsageStatistics, UsageVideo } from "./types"

const SCOPE_LINKS: Record<StatisticsScope, string> = {
    personal: ROUTES.statistics,
    workspace: ROUTES.workspaceStatistics,
    admin: ROUTES.adminStatistics,
}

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
    const showWorkspaceColumn = !isWorkspace
    const showAccounts = isAdmin || isWorkspace
    const showApiKeys = !isWorkspace
    const canDisableKeys = isAdmin && isSuperAdminRole(actorRole)

    const views = stats.videos.reduce((total, video) => total + video.viewCount, 0)
    const storage = stats.videos.reduce((total, video) => total + video.storageBytes, 0)
    const trashedBytes = stats.videos.reduce((total, video) => total + (video.trashedAt ? video.storageBytes : 0), 0)
    const activeVideos = stats.videos.filter((video) => !video.trashedAt)
    const uses = stats.apiKeys.reduce((total, key) => total + key.useCount, 0)

    const description = {
        personal: t("workspace.stats.description.personal"),
        workspace: t("workspace.stats.description.workspace", { workspace: workspaceName ?? t("workspace.stats.thisWorkspace") }),
        admin: t("workspace.stats.description.admin"),
    }[scope]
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
    const uploadTimes = stats.videos.map((video) => video.createdAt)

    const workspaceColumn = <T extends { workspaceName: string }>(): ResourceColumn<T> => ({
        id: "workspace",
        header: t("workspace.stats.col.workspace"),
        sortValue: (row) => row.workspaceName,
        cell: (row) => (
            <span className="inline-flex max-w-56 items-center gap-1.5 text-muted-foreground">
                <Building2 size={14} className="shrink-0" />
                <span className="truncate">{row.workspaceName}</span>
            </span>
        ),
    })

    const videoColumns: ResourceColumn<UsageVideo>[] = [
        {
            id: "title",
            header: t("workspace.stats.col.title"),
            sortValue: (video) => video.title,
            cell: (video) => (
                <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                    <Link href={ROUTES.video(video.publicId)} className="truncate">
                        {video.title}
                    </Link>
                </Button>
            ),
        },
        ...(showWorkspaceColumn ? [workspaceColumn<UsageVideo>()] : []),
        {
            id: "folder",
            header: t("workspace.stats.col.folder"),
            sortValue: (video) => video.folderName,
            cell: (video) => displayName(video.folderName),
        },
        ...(scope === "personal" ? [] : [{
            id: "owner",
            header: t("workspace.stats.col.owner"),
            sortValue: (video: UsageVideo) => video.ownerName,
            cell: (video: UsageVideo) => displayName(video.ownerName),
        }]),
        {
            id: "views",
            header: t("workspace.stats.col.views"),
            sortValue: (video) => video.viewCount,
            cell: (video) => video.viewCount.toLocaleString(locale),
        },
        {
            id: "storage",
            header: t("workspace.stats.col.storage"),
            className: "whitespace-nowrap",
            sortValue: (video) => video.storageBytes,
            cell: (video) => formatBytes(video.storageBytes),
        },
    ]

    const folderColumns: ResourceColumn<UsageFolder>[] = [
        {
            id: "name",
            header: t("workspace.stats.col.name"),
            sortValue: (folder) => folder.name,
            cell: (folder) => <span className="font-medium">{folder.name}</span>,
        },
        ...(showWorkspaceColumn ? [workspaceColumn<UsageFolder>()] : []),
        ...(scope === "personal" ? [] : [{
            id: "owner",
            header: t("workspace.stats.col.owner"),
            sortValue: (folder: UsageFolder) => folder.ownerName,
            cell: (folder: UsageFolder) => displayName(folder.ownerName),
        }]),
        {
            id: "videos",
            header: t("workspace.stats.col.videos"),
            sortValue: (folder) => folder.videoCount,
            cell: (folder) => folder.videoCount,
        },
        {
            id: "storage",
            header: t("workspace.stats.col.storage"),
            className: "whitespace-nowrap",
            sortValue: (folder) => folder.storageBytes,
            cell: (folder) => formatBytes(folder.storageBytes),
        },
    ]

    const accountColumns: ResourceColumn<UsageAccount>[] = [
        {
            id: "name",
            header: t("workspace.stats.col.name"),
            sortValue: (account) => account.name,
            cell: (account) => <span className="font-medium">{displayName(account.name)}</span>,
        },
        {
            id: "email",
            header: t("workspace.stats.col.email"),
            sortValue: (account) => account.email,
            cell: (account) => (
                <span className="block max-w-64 truncate">{displayName(account.email)}</span>
            ),
        },
        ...(isWorkspace ? [{
            id: "role",
            header: t("workspace.stats.col.role"),
            sortValue: (account: UsageAccount) => account.workspaceRole ?? null,
            cell: (account: UsageAccount) => t(`workspace.role.${account.workspaceRole ?? WorkspaceRole.VIEWER}` as const),
        }] : []),
        {
            id: "videos",
            header: t("workspace.stats.col.videos"),
            sortValue: (account) => account.videoCount,
            cell: (account) => account.videoCount,
        },
        {
            id: "storage",
            header: t("workspace.stats.col.storage"),
            className: "whitespace-nowrap",
            sortValue: (account) => account.storageBytes,
            cell: (account) => formatBytes(account.storageBytes),
        },
    ]

    return (
        <main className="relative isolate mx-auto flex w-full max-w-7xl flex-col gap-12 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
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
                                columns={[
                                    {
                                        id: "name",
                                        header: t("workspace.stats.col.name"),
                                        sortValue: (workspace) => workspace.name,
                                        cell: (workspace) => (
                                            <span className="block max-w-64 truncate font-medium">{workspace.name}</span>
                                        ),
                                    },
                                    {
                                        id: "owner",
                                        header: t("workspace.stats.col.owner"),
                                        sortValue: (workspace) => workspace.ownerName,
                                        cell: (workspace) => displayName(workspace.ownerName),
                                    },
                                    {
                                        id: "members",
                                        header: t("workspace.stats.col.members"),
                                        sortValue: (workspace) => workspace.memberCount,
                                        cell: (workspace) => workspace.memberCount,
                                    },
                                    {
                                        id: "folders",
                                        header: t("workspace.stats.col.folders"),
                                        sortValue: (workspace) => workspace.folderCount,
                                        cell: (workspace) => workspace.folderCount,
                                    },
                                    {
                                        id: "videos",
                                        header: t("workspace.stats.col.videos"),
                                        sortValue: (workspace) => workspace.videoCount,
                                        cell: (workspace) => workspace.videoCount,
                                    },
                                    {
                                        id: "views",
                                        header: t("workspace.stats.col.views"),
                                        sortValue: (workspace) => workspace.viewCount,
                                        cell: (workspace) => workspace.viewCount.toLocaleString(locale),
                                    },
                                    {
                                        id: "storage",
                                        header: t("workspace.stats.col.storage"),
                                        className: "whitespace-nowrap",
                                        sortValue: (workspace) => workspace.storageBytes,
                                        cell: (workspace) => formatBytes(workspace.storageBytes),
                                    },
                                ]}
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
        </main>
    )
}
