import { Folder } from "lucide-react"
import { AccessBadgeV1 } from "./badges"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminFolder } from "./types"
import { FolderEditDialog } from "./folder-edit-dialog"

export function FoldersTableV1({ folders, canManage }: { folders: AdminFolder[]; canManage: boolean }) {
    return (
        <ResourceTableV1
            rows={folders}
            getRowKey={(folder) => folder.id}
            empty={{
                title: "No folders",
                description: "Folders created for uploads will show up here.",
                icon: Folder,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    cell: (folder) => <span className="font-medium">{folder.name}</span>,
                },
                {
                    id: "path",
                    header: "Path",
                    cell: (folder) => (
                        <span className="block max-w-48 truncate text-muted-foreground">
                            {folder.path}
                        </span>
                    ),
                },
                {
                    id: "owner",
                    header: "Owner",
                    cell: (folder) => displayName(folder.ownerName),
                },
                {
                    id: "access",
                    header: "Access",
                    cell: (folder) => <AccessBadgeV1 isPublic={folder.isPublic} />,
                },
                {
                    id: "videos",
                    header: "Videos",
                    cell: (folder) => folder.videoCount,
                },
                {
                    id: "added",
                    header: "Added",
                    className: "whitespace-nowrap",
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
