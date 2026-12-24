"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { Building2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceRole } from "@/lib/workspace-roles"
import { useI18n } from "@/components/i18n-provider"
import { displayName, formatBytes } from "./format"
import type { ResourceColumn } from "./resource-table"
import type { StatisticsScope, UsageAccount, UsageFolder, UsageVideo, UsageWorkspace } from "./types"

/** Builds the workspace-name column shared by the video and folder statistics tables. */
function workspaceColumn<T extends { workspaceName: string }>(header: string): ResourceColumn<T> {
    return {
        id: "workspace",
        header,
        sortValue: (row) => row.workspaceName,
        cell: (row) => (
            <span className="inline-flex max-w-56 items-center gap-1.5 text-muted-foreground">
                <Building2 size={14} className="shrink-0" />
                <span className="truncate">{row.workspaceName}</span>
            </span>
        ),
    }
}

/** Returns the video statistics columns, hiding workspace on workspace scope and owner on personal scope. */
export function useVideoColumns(scope: StatisticsScope): ResourceColumn<UsageVideo>[] {
    const { t, locale } = useI18n()
    const showWorkspaceColumn = scope !== "workspace"
    return [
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
        ...(showWorkspaceColumn ? [workspaceColumn<UsageVideo>(t("workspace.stats.col.workspace"))] : []),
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
}

/** Returns the folder statistics columns, hiding workspace on workspace scope and owner on personal scope. */
export function useFolderColumns(scope: StatisticsScope): ResourceColumn<UsageFolder>[] {
    const { t } = useI18n()
    const showWorkspaceColumn = scope !== "workspace"
    return [
        {
            id: "name",
            header: t("workspace.stats.col.name"),
            sortValue: (folder) => folder.name,
            cell: (folder) => <span className="font-medium">{folder.name}</span>,
        },
        ...(showWorkspaceColumn ? [workspaceColumn<UsageFolder>(t("workspace.stats.col.workspace"))] : []),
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
}

/** Returns the account statistics columns, adding the workspace role column on workspace scope. */
export function useAccountColumns(isWorkspace: boolean): ResourceColumn<UsageAccount>[] {
    const { t } = useI18n()
    return [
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
}

/** Returns the admin-only workspace statistics columns. */
export function useWorkspaceColumns(): ResourceColumn<UsageWorkspace>[] {
    const { t, locale } = useI18n()
    return [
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
    ]
}
