"use client"

import { Ban } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import type { Role } from "@/lib/permission-map"
import { BanStatusBadgeV1 } from "./badges"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"
import { UserBanButton } from "./user-controls"

/** Renders the sortable Admin → Banned table listing actively banned accounts with ban type, expiry, reason, and unban action. */
export function BannedUsersTableV1({ users, actorRole, mailAvailable = false }: { users: AdminUser[]; actorRole: Role; mailAvailable?: boolean }) {
    const { t, locale } = useI18n()
    return (
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            initialSorting={[{ id: "bannedAt", desc: true }]}
            empty={{
                title: t("admin.banned.emptyTitle"),
                description: t("admin.banned.emptyDescription"),
                icon: Ban,
            }}
            columns={[
                {
                    id: "name",
                    header: t("admin.col.name"),
                    sortValue: (user) => user.name,
                    cell: (user) => <span className="font-medium">{displayName(user.name)}</span>,
                },
                {
                    id: "username",
                    header: t("admin.col.username"),
                    sortValue: (user) => user.username,
                    cell: (user) => (
                        <span className="block max-w-44 truncate text-muted-foreground">@{user.username}</span>
                    ),
                },
                {
                    id: "email",
                    header: t("admin.col.email"),
                    sortValue: (user) => user.email,
                    cell: (user) => (
                        <span className="block max-w-56 truncate">{displayName(user.email)}</span>
                    ),
                },
                {
                    id: "role",
                    header: t("admin.col.role"),
                    sortValue: (user) => ({ VIEWER: 0, USER: 1, ADMIN: 2, SUPER_ADMIN: 3 }[user.role]),
                    cell: (user) => <span className="text-sm">{t(`admin.role.${user.role}`)}</span>,
                },
                {
                    id: "type",
                    header: t("admin.col.type"),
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
                    header: t("admin.col.banned"),
                    sortValue: (user) => user.bannedAt ?? "",
                    cell: (user) => (
                        <span className="whitespace-nowrap text-sm text-muted-foreground">
                            {user.bannedAt ? formatCreatedAt(user.bannedAt, locale) : "—"}
                        </span>
                    ),
                },
                {
                    id: "expires",
                    header: t("admin.col.expires"),
                    sortValue: (user) => user.banExpiresAt ?? "9999",
                    cell: (user) => (
                        <span className="whitespace-nowrap text-sm text-muted-foreground">
                            {user.banExpiresAt ? formatCreatedAt(user.banExpiresAt, locale) : t("admin.never")}
                        </span>
                    ),
                },
                {
                    id: "reason",
                    header: t("admin.col.reason"),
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
                            <UserBanButton user={user} actorRole={actorRole} mailAvailable={mailAvailable} />
                        </div>
                    ),
                },
            ]}
        />
    )
}
