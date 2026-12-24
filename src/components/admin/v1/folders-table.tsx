"use client"

import { Folder, Lock, UserPlus, Users, type LucideIcon } from "lucide-react"
import { formatFolderVisibility, FolderVisibility } from "@/lib/folder-visibility"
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
    return (
        <ResourceTableV1
            rows={folders}
            getRowKey={(folder) => folder.id}
            initialSorting={[{ id: "added", desc: true }]}
            empty={{
                title: "No folders",
                description: "Folders created for uploads will show up here.",
                icon: Folder,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    sortValue: (folder) => folder.name,
                    cell: (folder) => <span className="font-medium">{folder.name}</span>,
                },
                {
                    id: "workspace",
                    header: "Workspace",
                    sortValue: (folder) => folder.workspaceName,
                    cell: (folder) => (
                        <span className="block max-w-48 truncate">{folder.workspaceName}</span>
                    ),
                },
                {
                    id: "path",
                    header: "Path",
                    sortValue: (folder) => folder.path,
                    cell: (folder) => (
                        <span className="block max-w-48 truncate text-muted-foreground">
                            {folder.path}
                        </span>
                    ),
                },
                {
                    id: "privacy",
                    header: "Privacy",
                    sortValue: (folder) => formatFolderVisibility(folder.visibility),
                    cell: (folder) => {
                        const Icon = PRIVACY_ICONS[folder.visibility]
                        return (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <Icon size={14} aria-hidden className="text-muted-foreground" />
                                {formatFolderVisibility(folder.visibility)}
                            </span>
                        )
                    },
                },
                {
                    id: "owner",
                    header: "Owner",
                    sortValue: (folder) => folder.ownerName,
                    cell: (folder) => displayName(folder.ownerName),
                },
                {
                    id: "members",
                    header: "Members",
                    sortValue: (folder) => folder.memberCount,
                    cell: (folder) => folder.memberCount,
                },
                {
                    id: "videos",
                    header: "Videos",
                    sortValue: (folder) => folder.videoCount,
                    cell: (folder) => folder.videoCount,
                },
                {
                    id: "added",
                    header: "Added",
                    className: "whitespace-nowrap",
                    sortValue: (folder) => folder.createdAt,
                    cell: (folder) => formatCreatedAt(folder.createdAt),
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
