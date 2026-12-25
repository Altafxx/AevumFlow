"use client"

import { useState } from "react"
import { UserCog, Users } from "lucide-react"
import { bulkUpdateUserRoles } from "@/app/action/admin-bulk"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { canChangeUserRole, isSuperAdminRole, Role, rolesUpTo } from "@/lib/permission-map"
import { BanStatusBadgeV1 } from "./badges"
import { BulkActionBar, useBulkAction, useRowSelection } from "./bulk-selection"
import { displayName } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminUser } from "./types"
import { UserBanButton, UserProfileButton, UserRoleControl } from "./user-controls"

/** Renders the sortable Admin → Users table with role controls and super-admin profile editing. */
export function UsersTableV1({ users, actorRole, mailAvailable = false }: { users: AdminUser[]; actorRole: Role; mailAvailable?: boolean }) {
    const { t } = useI18n()
    const selection = useRowSelection(users, (user) => user.id)
    const bulk = useBulkAction()
    const bulkRoles = rolesUpTo(actorRole).filter((role) => role !== Role.SUPER_ADMIN)
    const [nextRole, setNextRole] = useState<Role | null>(null)
    const [confirmRole, setConfirmRole] = useState(false)
    const count = selection.selected.size
    const roleName = nextRole ? t(`admin.role.${nextRole}`) : ""

    const onChangeRoles = () => {
        if (!nextRole) return
        bulk.run(
            () => bulkUpdateUserRoles(selection.selectedRows.map((user) => user.id), nextRole),
            {
                done: (done) => t(done === 1 ? "admin.bulk.roleChanged.one" : "admin.bulk.roleChanged.other", { count: done, role: roleName }),
                skipped: (skipped) => t("admin.bulk.skippedRole", { count: skipped }),
            },
            () => {
                setConfirmRole(false)
                selection.clear()
            },
        )
    }

    return (
        <div className="flex flex-col gap-4">
            {count > 0 ? (
                <BulkActionBar count={count} onClear={selection.clear}>
                    <Select value={nextRole ?? ""} onValueChange={(value) => setNextRole(bulkRoles.find((role) => role === value) ?? null)}>
                        <SelectTrigger className="h-8 w-40" aria-label={t("admin.bulk.roleLabel")}>
                            <SelectValue placeholder={t("admin.bulk.roleLabel")} />
                        </SelectTrigger>
                        <SelectContent>
                            {bulkRoles.map((role) => (
                                <SelectItem key={role} value={role}>{t(`admin.role.${role}`)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button type="button" size="sm" disabled={!nextRole || bulk.pending} onClick={() => setConfirmRole(true)}>
                        <UserCog />
                        {t("admin.bulk.changeRole")}
                    </Button>
                </BulkActionBar>
            ) : null}
        <ResourceTableV1
            rows={users}
            getRowKey={(user) => user.id}
            initialSorting={[{ id: "email", desc: false }]}
            selection={{
                selected: selection.selected,
                onChange: selection.setSelected,
                canSelect: (user) => canChangeUserRole(actorRole, user.role, user.role),
                rowLabel: (user) => user.username,
            }}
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

            <Dialog open={confirmRole} onOpenChange={(open) => { if (!open && !bulk.pending) setConfirmRole(false) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t(count === 1 ? "admin.bulk.roleTitle.one" : "admin.bulk.roleTitle.other", { count, role: roleName })}</DialogTitle>
                        <DialogDescription>{t("admin.bulk.roleBody")}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmRole(false)} disabled={bulk.pending}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" onClick={onChangeRoles} disabled={bulk.pending || !nextRole || count === 0}>
                            <UserCog />
                            {bulk.pending ? t("admin.bulk.working") : t("admin.bulk.changeRole")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
