"use client"

import { Ban } from "lucide-react"
import { formatRole, type Role } from "@/lib/permission-map"
import { BanStatusBadgeV1 } from "./badges"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"
import { UserBanButton } from "./user-controls"

/** Renders the sortable Admin → Banned table listing actively banned accounts with ban type, expiry, reason, and unban action. */
export function BannedUsersTableV1({ users, actorRole }: { users: AdminUser[]; actorRole: Role }) {
    return (
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            initialSorting={[{ id: "bannedAt", desc: true }]}
            empty={{
                title: "No banned users",
                description: "Accounts that are permanently or temporarily banned will show up here.",
                icon: Ban,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    sortValue: (user) => user.name,
                    cell: (user) => <span className="font-medium">{displayName(user.name)}</span>,
                },
                {
                    id: "username",
                    header: "Username",
                    sortValue: (user) => user.username,
                    cell: (user) => (
                        <span className="block max-w-44 truncate text-muted-foreground">@{user.username}</span>
                    ),
                },
                {
                    id: "email",
                    header: "Email",
                    sortValue: (user) => user.email,
                    cell: (user) => (
                        <span className="block max-w-56 truncate">{displayName(user.email)}</span>
                    ),
                },
                {
                    id: "role",
                    header: "Role",
                    sortValue: (user) => ({ VIEWER: 0, USER: 1, ADMIN: 2, SUPER_ADMIN: 3 }[user.role]),
                    cell: (user) => <span className="text-sm">{formatRole(user.role)}</span>,
                },
                {
                    id: "type",
                    header: "Type",
                    sortValue: (user) => (user.banExpiresAt ? "Temporary" : "Permanent"),
                    cell: (user) => (
                        <BanStatusBadgeV1
                            variant="type"
                            banExpiresAt={user.banExpiresAt}
                            banReason={user.banReason}
                        />
                    ),
                },
                {
                    id: "bannedAt",
                    header: "Banned",
                    sortValue: (user) => user.bannedAt ?? "",
                    cell: (user) => (
                        <span className="whitespace-nowrap text-sm text-muted-foreground">
                            {user.bannedAt ? formatCreatedAt(user.bannedAt) : "—"}
                        </span>
                    ),
                },
                {
                    id: "expires",
                    header: "Expires",
                    sortValue: (user) => user.banExpiresAt ?? "9999",
                    cell: (user) => (
                        <span className="whitespace-nowrap text-sm text-muted-foreground">
                            {user.banExpiresAt ? formatCreatedAt(user.banExpiresAt) : "Never"}
                        </span>
                    ),
                },
                {
                    id: "reason",
                    header: "Reason",
                    sortValue: (user) => user.banReason ?? "",
                    cell: (user) => (
                        <span className="block max-w-56 truncate text-sm text-muted-foreground" title={user.banReason ?? undefined}>
                            {user.banReason || "—"}
                        </span>
                    ),
                },
                {
                    id: "actions",
                    header: "",
                    cell: (user) => (
                        <div className="flex items-center justify-end">
                            <UserBanButton user={user} actorRole={actorRole} />
                        </div>
                    ),
                },
            ]}
        />
    )
}
