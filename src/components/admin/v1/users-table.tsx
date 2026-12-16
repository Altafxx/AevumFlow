import { Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { formatRole } from "@/lib/permission-map"
import { displayName, formatBytes } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"

export function UsersTableV1({ users }: { users: AdminUser[] }) {
    return (
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            empty={{
                title: "No users",
                description: "Registered accounts will show up here.",
                icon: Users,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    cell: (user) => <span className="font-medium">{displayName(user.name)}</span>,
                },
                {
                    id: "email",
                    header: "Email",
                    cell: (user) => (
                        <span className="block max-w-64 truncate">{displayName(user.email)}</span>
                    ),
                },
                {
                    id: "videos",
                    header: "Videos",
                    cell: (user) => user.videoCount,
                },
                {
                    id: "folders",
                    header: "Folders",
                    cell: (user) => user.folderCount,
                },
                {
                    id: "storage",
                    header: "Storage",
                    className: "whitespace-nowrap",
                    cell: (user) => formatBytes(user.storageBytes),
                },
                {
                    id: "role",
                    header: "Role",
                    cell: (user) => <Badge variant="secondary">{formatRole(user.role)}</Badge>,
                },
                {
                    id: "verification",
                    header: "Verification",
                    cell: (user) => (
                        <Badge variant={user.emailVerified ? "secondary" : "outline"}>
                            {user.emailVerified ? "Verified" : "Unverified"}
                        </Badge>
                    ),
                },
            ]}
        />
    )
}
