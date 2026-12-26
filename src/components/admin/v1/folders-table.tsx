"use client"

import { Folder, Lock, UserPlus, Users, type LucideIcon } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { FolderVisibility } from "@/lib/folder-visibility"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminFolder } from "./types"
import { FolderEditDialog } from "./folder-edit-dialog"

const PRIVACY_ICONS: Record<FolderVisibility, LucideIcon> = {
    [FolderVisibility.WORKSPACE]: Users,
    [FolderVisibility.INVITATION]: UserPlus,
    [FolderVisibility.PRIVATE]: Lock,
}

/** Renders the sortable Admin → Folders table with privacy icons and optional super-admin edit/delete controls. */
export function FoldersTableV1({ folders, canManage }: { folders: AdminFolder[]; canManage: boolean }) {
    const { t, locale } = useI18n()
    return (
        <ResourceTableV1
            rows={folders}
            getRowKey={(folder) => folder.id}
            initialSorting={[{ id: "added", desc: true }]}
            empty={{
                title: t("admin.folders.emptyTitle"),
                description: t("admin.folders.emptyDescription"),
                icon: Folder,
            }}
            columns={[
                {
                    id: "name",
                    header: t("admin.col.name"),
                    sortValue: (folder) => folder.name,
                    cell: (folder) => <span className="font-medium">{folder.name}</span>,
                },
                {
                    id: "workspace",
                    header: t("admin.col.workspace"),
                    sortValue: (folder) => folder.workspaceName,
                    cell: (folder) => (
                        <span className="block max-w-48 truncate">{folder.workspaceName}</span>
                    ),
                },
                {
                    id: "path",
                    header: t("admin.col.path"),
                    sortValue: (folder) => folder.path,
                    cell: (folder) => (
                        <span className="block max-w-48 truncate text-muted-foreground">
                            {folder.path}
                        </span>
                    ),
                },
                {
                    id: "privacy",
                    header: t("admin.col.privacy"),
                    sortValue: (folder) => t(`folderVisibility.${folder.visibility}.label`),
                    cell: (folder) => {
                        const Icon = PRIVACY_ICONS[folder.visibility]
                        return (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <Icon size={14} aria-hidden className="text-muted-foreground" />
                                {t(`folderVisibility.${folder.visibility}.label`)}
                            </span>
                        )
                    },
                },
                {
                    id: "owner",
                    header: t("admin.col.owner"),
                    sortValue: (folder) => folder.ownerName,
                    cell: (folder) => displayName(folder.ownerName),
                },
                {
                    id: "members",
                    header: t("admin.col.members"),
                    sortValue: (folder) => folder.memberCount,
                    cell: (folder) => folder.memberCount,
                },
                {
                    id: "videos",
                    header: t("admin.col.videos"),
                    sortValue: (folder) => folder.videoCount,
                    cell: (folder) => folder.videoCount,
                },
                {
                    id: "added",
                    header: t("admin.col.added"),
                    className: "whitespace-nowrap",
                    sortValue: (folder) => folder.createdAt,
                    cell: (folder) => formatCreatedAt(folder.createdAt, locale),
                },
                ...(canManage
                    ? [{
                        id: "edit",
                        header: "",
                        cell: (folder: AdminFolder) => <FolderEditDialog folder={folder} />,
                    }]
                    : []),
            ]}
        />
    )
}
