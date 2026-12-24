"use client"

import { Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"
import { UserBanButton, UserProfileButton, UserRoleControl } from "./user-controls"

/** Renders the sortable Admin → Users table with role controls and super-admin profile editing. */
export function UsersTableV1({ users, actorRole }: { users: AdminUser[]; actorRole: Role }) {
    return (
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            initialSorting={[{ id: "email", desc: false }]}
            empty={{
                title: "No users",
                description: "Registered accounts will show up here.",
                icon: Users,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    sortValue: (user) => user.name,
                    cell: (user) => (
                        <span className="inline-flex items-center gap-2 font-medium">
                            <span>{displayName(user.name)}</span>
                            {user.bannedAt ? (
                                <Badge
                                    variant="destructive"
                                    title={[
                                        user.banExpiresAt ? `Expires ${formatCreatedAt(user.banExpiresAt)}` : null,
                                        user.banReason,
                                    ].filter(Boolean).join(" — ") || undefined}
                                >
                                    {user.banExpiresAt ? "Temp banned" : "Banned"}
                                </Badge>
                            ) : null}
                        </span>
                    ),
                },
                {
                    id: "username",
                    header: "Username",
                    sortValue: (user) => user.username,
                    cell: (user) => (
                        <span className="block max-w-48 truncate text-muted-foreground">@{user.username}</span>
                    ),
                },
                {
                    id: "email",
                    header: "Email",
                    sortValue: (user) => user.email,
                    cell: (user) => (
                        <span className="block max-w-64 truncate">{displayName(user.email)}</span>
                    ),
                },
                {
                    id: "videos",
                    header: "Videos",
                    sortValue: (user) => user.videoCount,
                    cell: (user) => user.videoCount,
                },
                {
                    id: "folders",
                    header: "Folders",
                    sortValue: (user) => user.folderCount,
                    cell: (user) => user.folderCount,
                },
                {
                    id: "role",
                    header: "Role",
                    sortValue: (user) => ({ VIEWER: 0, USER: 1, ADMIN: 2, SUPER_ADMIN: 3 }[user.role]),
                    cell: (user) => <UserRoleControl user={user} actorRole={actorRole} />,
                },
                {
                    id: "verification",
                    header: "Verification",
                    sortValue: (user) => user.emailVerified ? "Verified" : "Unverified",
                    cell: (user) => (
                        <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            <span aria-hidden className={`size-2 rounded-full ${user.emailVerified ? "bg-emerald-500" : "bg-muted-foreground/50"}`} />

                        </span>
                    ),
                },
                {
                    id: "actions",
                    header: "",
                    cell: (user: AdminUser) => (
                        <div className="flex items-center justify-end gap-1">
                            {isSuperAdminRole(actorRole) ? (
                                <UserProfileButton user={user} actorRole={actorRole} />
                            ) : null}
                            <UserBanButton user={user} actorRole={actorRole} />
                        </div>
                    ),
                },
            ]}
        />
    )
}
