"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { Building2, Folder, UserRound, Video } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MostWatchedChart, StorageMeter, UploadsChart } from "@/components/statistics-charts"
import { cn } from "@/lib/utils"
import { formatWorkspaceRole } from "@/lib/workspace-roles"
import { ApiKeysTableV1 } from "./api-keys-table"
import { displayName, formatBytes } from "./format"
import { ResourceTableV1, TableSection, type ResourceColumn } from "./resource-table"
import { TotalsStrip } from "./totals-strip"
import { Role, isSuperAdminRole } from "@/lib/permission-map"
import type { StatisticsScope, UsageAccount, UsageFolder, UsageStatistics, UsageVideo } from "./types"

const SCOPE_LINKS: Record<StatisticsScope, { label: string; href: string }> = {
    personal: { label: "Personal", href: ROUTES.statistics },
    workspace: { label: "Workspace", href: ROUTES.workspaceStatistics },
    admin: { label: "Admin", href: ROUTES.adminStatistics },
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
        personal: "Views, storage, and API key use for your uploads, across every workspace.",
        workspace: `Views and storage for every video and folder in ${workspaceName ?? "this workspace"}.`,
        admin: "Views, API key use, and storage by workspace, video, folder, and account.",
    }[scope]
    const baseStorageDetail = {
        personal: "Video files, previews, and manifests for your uploads.",
        workspace: "Video files, previews, and manifests in this workspace.",
        admin: "Video files, previews, and manifests for every account.",
    }[scope]
    const storageDetail = trashedBytes > 0
        ? `${baseStorageDetail} Includes ${formatBytes(trashedBytes)} in trash.`
        : baseStorageDetail

    const totals = [
        {
            label: "Views",
            value: views.toLocaleString(),
            detail: "Playback starts. The same viewer counts again after 30 minutes.",
        },
        {
            label: "Storage",
            value: formatBytes(storage),
            detail: storageDetail,
        },
        {
            label: "Videos",
            value: stats.videos.length.toLocaleString(),
            detail: `${stats.folders.length.toLocaleString()} ${stats.folders.length === 1 ? "folder" : "folders"}.`,
        },
        showApiKeys
            ? {
                label: "API key uses",
                value: uses.toLocaleString(),
                detail: "Playback starts made with a key.",
            }
            : {
                label: "Members",
                value: stats.accounts.length.toLocaleString(),
                detail: "People in this workspace.",
            },
    ]

    const storageEntries = isWorkspace
        ? activeVideos.map((video) => ({ label: video.folderName ?? "Not in a folder", bytes: video.storageBytes }))
        : activeVideos.map((video) => ({ label: video.workspaceName, bytes: video.storageBytes }))
    const uploadTimes = stats.videos.map((video) => video.createdAt)

    const workspaceColumn = <T extends { workspaceName: string }>(): ResourceColumn<T> => ({
        id: "workspace",
        header: "Workspace",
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
            header: "Title",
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
            header: "Folder",
            sortValue: (video) => video.folderName,
            cell: (video) => displayName(video.folderName),
        },
        ...(scope === "personal" ? [] : [{
            id: "owner",
            header: "Owner",
            sortValue: (video: UsageVideo) => video.ownerName,
            cell: (video: UsageVideo) => displayName(video.ownerName),
        }]),
        {
            id: "views",
            header: "Views",
            sortValue: (video) => video.viewCount,
            cell: (video) => video.viewCount.toLocaleString(),
        },
        {
            id: "storage",
            header: "Storage",
            className: "whitespace-nowrap",
            sortValue: (video) => video.storageBytes,
            cell: (video) => formatBytes(video.storageBytes),
        },
    ]

    const folderColumns: ResourceColumn<UsageFolder>[] = [
        {
            id: "name",
            header: "Name",
            sortValue: (folder) => folder.name,
            cell: (folder) => <span className="font-medium">{folder.name}</span>,
        },
        ...(showWorkspaceColumn ? [workspaceColumn<UsageFolder>()] : []),
        ...(scope === "personal" ? [] : [{
            id: "owner",
            header: "Owner",
            sortValue: (folder: UsageFolder) => folder.ownerName,
            cell: (folder: UsageFolder) => displayName(folder.ownerName),
        }]),
        {
            id: "videos",
            header: "Videos",
            sortValue: (folder) => folder.videoCount,
            cell: (folder) => folder.videoCount,
        },
        {
            id: "storage",
            header: "Storage",
            className: "whitespace-nowrap",
            sortValue: (folder) => folder.storageBytes,
            cell: (folder) => formatBytes(folder.storageBytes),
        },
    ]

    const accountColumns: ResourceColumn<UsageAccount>[] = [
        {
            id: "name",
            header: "Name",
            sortValue: (account) => account.name,
            cell: (account) => <span className="font-medium">{displayName(account.name)}</span>,
        },
        {
            id: "email",
            header: "Email",
            sortValue: (account) => account.email,
            cell: (account) => (
                <span className="block max-w-64 truncate">{displayName(account.email)}</span>
            ),
        },
        ...(isWorkspace ? [{
            id: "role",
            header: "Role",
            sortValue: (account: UsageAccount) => account.workspaceRole ?? null,
            cell: (account: UsageAccount) => formatWorkspaceRole(account.workspaceRole),
        }] : []),
        {
            id: "videos",
            header: "Videos",
            sortValue: (account) => account.videoCount,
            cell: (account) => account.videoCount,
        },
        {
            id: "storage",
            header: "Storage",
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
                        {isWorkspace && workspaceName ? `Statistics for ${workspaceName}` : "Statistics"}
                    </h1>
                    <p className="mt-2 max-w-[65ch] text-muted-foreground">{description}</p>
                </div>
                {scopes.length > 1 ? (
                    <nav aria-label="Statistics" className="inline-flex w-fit rounded-lg bg-muted p-1">
                        {scopes.map((item) => (
                            <Link
                                key={item}
                                href={SCOPE_LINKS[item].href}
                                aria-current={item === scope ? "page" : undefined}
                                className={cn(
                                    "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                                    item === scope && "bg-background text-foreground shadow-sm",
                                )}
                            >
                                {SCOPE_LINKS[item].label}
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
                title="Where storage goes"
                entries={storageEntries}
                groupLabel={isWorkspace ? "folder" : "workspace"}
                trashedBytes={trashedBytes}
            />

            <Tabs defaultValue={isAdmin ? "workspaces" : "videos"} className="border-t pt-10">
                <TabsList>
                    {isAdmin ? (
                        <TabsTrigger value="workspaces" className="gap-2">
                            Workspaces
                            <Badge variant="secondary">{stats.workspaces.length}</Badge>
                        </TabsTrigger>
                    ) : null}
                    <TabsTrigger value="videos" className="gap-2">
                        Videos
                        <Badge variant="secondary">{stats.videos.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="folders" className="gap-2">
                        Folders
                        <Badge variant="secondary">{stats.folders.length}</Badge>
                    </TabsTrigger>
                    {showAccounts ? (
                        <TabsTrigger value="accounts" className="gap-2">
                            {isWorkspace ? "Members" : "Accounts"}
                            <Badge variant="secondary">{stats.accounts.length}</Badge>
                        </TabsTrigger>
                    ) : null}
                    {showApiKeys ? (
                        <TabsTrigger value="api-keys" className="gap-2">
                            API keys
                            <Badge variant="secondary">{stats.apiKeys.length}</Badge>
                        </TabsTrigger>
                    ) : null}
                </TabsList>

                {isAdmin ? (
                    <TabsContent value="workspaces" className="mt-4">
                        <TableSection description="Views and storage add up every video in the workspace.">
                            <ResourceTableV1
                                rows={stats.workspaces}
                                getRowKey={(workspace) => workspace.id}
                                initialSorting={[{ id: "storage", desc: true }]}
                                empty={{
                                    title: "No workspaces",
                                    description: "Workspaces will show up here.",
                                    icon: Building2,
                                }}
                                columns={[
                                    {
                                        id: "name",
                                        header: "Name",
                                        sortValue: (workspace) => workspace.name,
                                        cell: (workspace) => (
                                            <span className="block max-w-64 truncate font-medium">{workspace.name}</span>
                                        ),
                                    },
                                    {
                                        id: "owner",
                                        header: "Owner",
                                        sortValue: (workspace) => workspace.ownerName,
                                        cell: (workspace) => displayName(workspace.ownerName),
                                    },
                                    {
                                        id: "members",
                                        header: "Members",
                                        sortValue: (workspace) => workspace.memberCount,
                                        cell: (workspace) => workspace.memberCount,
                                    },
                                    {
                                        id: "folders",
                                        header: "Folders",
                                        sortValue: (workspace) => workspace.folderCount,
                                        cell: (workspace) => workspace.folderCount,
                                    },
                                    {
                                        id: "videos",
                                        header: "Videos",
                                        sortValue: (workspace) => workspace.videoCount,
                                        cell: (workspace) => workspace.videoCount,
                                    },
                                    {
                                        id: "views",
                                        header: "Views",
                                        sortValue: (workspace) => workspace.viewCount,
                                        cell: (workspace) => workspace.viewCount.toLocaleString(),
                                    },
                                    {
                                        id: "storage",
                                        header: "Storage",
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
                    <TableSection description="A view is one playback start. The same viewer counts again after 30 minutes.">
                        <ResourceTableV1
                            rows={stats.videos}
                            getRowKey={(video) => video.id}
                            initialSorting={[{ id: "views", desc: true }]}
                            empty={{
                                title: "No videos",
                                description: "Uploaded videos will show up here.",
                                icon: Video,
                            }}
                            columns={videoColumns}
                        />
                    </TableSection>
                </TabsContent>

                <TabsContent value="folders" className="mt-4">
                    <TableSection description="Storage is the video files inside each folder.">
                        <ResourceTableV1
                            rows={stats.folders}
                            getRowKey={(folder) => folder.id}
                            initialSorting={[{ id: "storage", desc: true }]}
                            empty={{
                                title: "No folders",
                                description: "Folders created for uploads will show up here.",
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
                                ? "Videos and storage each member uploaded to this workspace."
                                : "Storage is the video files that account owns."}
                        >
                            <ResourceTableV1
                                rows={stats.accounts}
                                getRowKey={(account) => account.id}
                                initialSorting={[{ id: "storage", desc: true }]}
                                empty={{
                                    title: isWorkspace ? "No members" : "No accounts",
                                    description: isWorkspace
                                        ? "Workspace members will show up here."
                                        : "Registered accounts will show up here.",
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
                                ? "Disabling a key stops it from playing videos."
                                : "Playback starts made with each key."}
                        >
                            <ApiKeysTableV1 apiKeys={stats.apiKeys} canDisable={canDisableKeys} />
                        </TableSection>
                    </TabsContent>
                ) : null}
            </Tabs>
        </main>
    )
}
