import { Folder } from "lucide-react"
import { AccessBadgeV1 } from "./badges"
import { displayName, formatBytes, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminFolder } from "./types"

export function FoldersTableV1({ folders }: { folders: AdminFolder[] }) {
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
                    id: "storage",
                    header: "Storage",
                    className: "whitespace-nowrap",
                    cell: (folder) => formatBytes(folder.storageBytes),
                },
                {
                    id: "added",
                    header: "Added",
                    className: "whitespace-nowrap",
                    cell: (folder) => formatCreatedAt(folder.createdAt),
                },
            ]}
        />
    )
}
