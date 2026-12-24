"use client"

import { Users } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import { BanStatusBadgeV1 } from "./badges"
import { displayName } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"
import { UserBanButton, UserProfileButton, UserRoleControl } from "./user-controls"

/** Renders the sortable Admin → Users table with role controls and super-admin profile editing. */
export function UsersTableV1({ users, actorRole, mailAvailable = false }: { users: AdminUser[]; actorRole: Role; mailAvailable?: boolean }) {
    const { t } = useI18n()
    return (
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            initialSorting={[{ id: "email", desc: false }]}
            empty={{
                title: t("admin.users.emptyTitle"),
                description: t("admin.users.emptyDescription"),
                icon: Users,
            }}
            columns={[
                {
                    id: "name",
                    header: t("admin.col.name"),
                    sortValue: (user) => user.name,
                    cell: (user) => (
                        <span className="inline-flex items-center gap-2 font-medium">
                            <span>{displayName(user.name)}</span>
                            {user.bannedAt ? (
                                <BanStatusBadgeV1 banExpiresAt={user.banExpiresAt} banReason={user.banReason} />
                            ) : null}
                        </span>
                    ),
                },
                {
                    id: "username",
                    header: t("admin.col.username"),
                    sortValue: (user) => user.username,
                    cell: (user) => (
                        <span className="block max-w-48 truncate text-muted-foreground">@{user.username}</span>
                    ),
                },
                {
                    id: "email",
                    header: t("admin.col.email"),
                    sortValue: (user) => user.email,
                    cell: (user) => (
                        <span className="block max-w-64 truncate">{displayName(user.email)}</span>
                    ),
                },
                {
                    id: "videos",
                    header: t("admin.col.videos"),
                    sortValue: (user) => user.videoCount,
                    cell: (user) => user.videoCount,
                },
                {
                    id: "folders",
                    header: t("admin.col.folders"),
                    sortValue: (user) => user.folderCount,
                    cell: (user) => user.folderCount,
                },
                {
                    id: "role",
                    header: t("admin.col.role"),
                    sortValue: (user) => ({ VIEWER: 0, USER: 1, ADMIN: 2, SUPER_ADMIN: 3 }[user.role]),
                    cell: (user) => <UserRoleControl user={user} actorRole={actorRole} />,
                },
                {
                    id: "verification",
                    header: t("admin.col.verification"),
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
                            <UserBanButton user={user} actorRole={actorRole} mailAvailable={mailAvailable} />
                        </div>
                    ),
                },
            ]}
        />
    )
}
