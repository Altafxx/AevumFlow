"use client"

import { useState } from "react"
import { toast } from "sonner"
import { fetchAdminDirectoryPage } from "@/app/action/admin-directory"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/components/i18n-provider"
import type { Role } from "@/lib/permission-map"
import { FoldersTableV1 } from "./folders-table"
import { TrashTableV1 } from "./trash-table"
import { UsersTableV1 } from "./users-table"
import { VideosTableV1 } from "./videos-table"
import type { AdminDirectoryKind, AdminFolder, AdminUser, AdminVideo } from "./types"

type RowsByKind = {
    videos: AdminVideo[]
    trash: AdminVideo[]
    folders: AdminFolder[]
    users: AdminUser[]
}

/**
 * One admin table that starts with its first server-loaded page and appends the next page on "Load more". Loaded rows reset to
 * the first page whenever the server re-renders the directory (for example after `router.refresh()`).
 */
export function PagedAdminTable<Kind extends AdminDirectoryKind>({
    kind,
    initialRows,
    total,
    canManage,
    actorRole,
    searchQuery = "",
    mailAvailable = false,
}: {
    kind: Kind
    initialRows: RowsByKind[Kind]
    total: number
    canManage: boolean
    actorRole: Role
    /** Video search query string the first page was loaded with, so "Load more" pages through the same matches. */
    searchQuery?: string
    mailAvailable?: boolean
}) {
    const { t } = useI18n()
    const [rows, setRows] = useState<RowsByKind[Kind]>(initialRows)
    const [source, setSource] = useState(initialRows)
    const [loading, setLoading] = useState(false)

    if (source !== initialRows) {
        setSource(initialRows)
        setRows(initialRows)
    }

    const loadMore = async () => {
        setLoading(true)
        try {
            const next = await fetchAdminDirectoryPage(kind, rows.length, searchQuery)
            setRows((current) => [...current, ...next] as RowsByKind[Kind])
        } catch {
            toast.error(t("admin.table.loadFailed"))
        } finally {
            setLoading(false)
        }
    }

    const hasMore = rows.length < total

    return (
        <div className="flex flex-col gap-4">
            {kind === "videos" ? <VideosTableV1 videos={rows as AdminVideo[]} canManage={canManage} searching={searchQuery !== ""} /> : null}
            {kind === "trash" ? <TrashTableV1 videos={rows as AdminVideo[]} canManage={canManage} /> : null}
            {kind === "folders" ? <FoldersTableV1 folders={rows as AdminFolder[]} canManage={canManage} /> : null}
            {kind === "users" ? <UsersTableV1 users={rows as AdminUser[]} actorRole={actorRole} mailAvailable={mailAvailable} /> : null}
            {hasMore ? (
                <div className="flex justify-center">
                    <Button type="button" variant="outline" onClick={() => void loadMore()} disabled={loading}>
                        {loading
                            ? t("common.loading")
                            : t("admin.table.loadMore", { shown: rows.length, total })}
                    </Button>
                </div>
            ) : null}
        </div>
    )
}
