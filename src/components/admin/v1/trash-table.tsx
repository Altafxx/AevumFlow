"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { bulkPermanentlyDeleteAdminVideos, bulkRestoreAdminVideos } from "@/app/action/admin-bulk"
import { permanentlyDeleteAdminVideo, restoreAdminVideo } from "@/app/action/admin-content"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { daysUntilPurge, TRASH_RETENTION_DAYS } from "@/lib/trash-retention"
import { BulkActionBar, useBulkAction, useRowSelection } from "./bulk-selection"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1, type ResourceColumn } from "./resource-table"
import type { AdminVideo } from "./types"

/** Renders the Admin → Trash table with purge countdowns and super-admin restore (`restoreAdminVideo`) and permanent-delete (`permanentlyDeleteAdminVideo`) actions. */
export function TrashTableV1({
    videos,
    canManage,
}: {
    videos: AdminVideo[]
    canManage: boolean
}) {
    const { t, locale } = useI18n()
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const [confirmTarget, setConfirmTarget] = useState<AdminVideo | null>(null)
    const selection = useRowSelection(videos, (video) => video.id)
    const bulk = useBulkAction()
    const [confirmPurge, setConfirmPurge] = useState(false)
    const count = selection.selected.size
    const selectedIds = () => selection.selectedRows.map((video) => video.id)

    const onBulkRestore = () => bulk.run(
        () => bulkRestoreAdminVideos(selectedIds()),
        {
            done: (done) => t(done === 1 ? "admin.bulk.restored.one" : "admin.bulk.restored.other", { count: done }),
            skipped: (skipped) => t("admin.bulk.skippedTrash", { count: skipped }),
        },
        selection.clear,
    )

    const onBulkPurge = () => bulk.run(
        () => bulkPermanentlyDeleteAdminVideos(selectedIds()),
        {
            done: (done) => t(done === 1 ? "admin.bulk.purged.one" : "admin.bulk.purged.other", { count: done }),
            skipped: (skipped) => t("admin.bulk.skippedTrash", { count: skipped }),
        },
        () => {
            setConfirmPurge(false)
            selection.clear()
        },
    )

    const onRestore = (video: AdminVideo) => {
        startTransition(async () => {
            const result = await restoreAdminVideo(video.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.trash.restored"))
            router.refresh()
        })
    }

    const onDeleteForever = () => {
        if (!confirmTarget) return
        const target = confirmTarget
        startTransition(async () => {
            const result = await permanentlyDeleteAdminVideo(target.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setConfirmTarget(null)
            toast.success(t("admin.trash.purged"))
            router.refresh()
        })
    }

    const columns: ResourceColumn<AdminVideo>[] = [
        {
            id: "title",
            header: t("admin.col.title"),
            sortValue: (video) => video.title,
            cell: (video) => <span className="block max-w-64 truncate font-medium">{video.title}</span>,
        },
        {
            id: "file",
            header: t("admin.col.file"),
            sortValue: (video) => video.filename,
            cell: (video) => <span className="block max-w-48 truncate text-muted-foreground">{video.filename}</span>,
        },
        {
            id: "owner",
            header: t("admin.col.owner"),
            sortValue: (video) => video.ownerName,
            cell: (video) => displayName(video.ownerName),
        },
        {
            id: "trashed",
            header: t("admin.col.trashed"),
            className: "whitespace-nowrap",
            sortValue: (video) => (video.trashedAt ? Date.parse(video.trashedAt) : 0),
            cell: (video) => (video.trashedAt ? formatCreatedAt(video.trashedAt, locale) : "—"),
        },
        {
            id: "deletesIn",
            header: t("admin.col.deletesIn"),
            className: "whitespace-nowrap",
            sortValue: (video) => (video.trashedAt ? daysUntilPurge(video.trashedAt) : 0),
            cell: (video) => {
                const days = video.trashedAt ? daysUntilPurge(video.trashedAt) : 0
                return (
                    <span className="inline-flex items-center gap-1.5 text-destructive">
                        <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
                        {days <= 0 ? t("admin.trash.dueNow") : t(days === 1 ? "admin.trash.days.one" : "admin.trash.days.other", { count: days })}
                    </span>
                )
            },
        },
        ...(canManage
            ? [
                {
                    id: "actions",
                    header: "",
                    className: "w-28 text-right",
                    cell: (video: AdminVideo) => (
                        <div className="flex items-center justify-end gap-1">
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={t("admin.trash.restoreName", { title: video.title })}
                                disabled={pending}
                                onClick={() => onRestore(video)}
                            >
                                <RotateCcw className="h-4 w-4" aria-hidden />
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-destructive hover:text-destructive"
                                aria-label={t("admin.trash.deleteForeverName", { title: video.title })}
                                disabled={pending}
                                onClick={() => setConfirmTarget(video)}
                            >
                                <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                        </div>
                    ),
                } satisfies ResourceColumn<AdminVideo>,
            ]
            : []),
    ]

    return (
        <div className="flex flex-col gap-4">
            {canManage && count > 0 ? (
                <BulkActionBar count={count} onClear={selection.clear}>
                    <Button type="button" variant="outline" size="sm" onClick={onBulkRestore} disabled={bulk.pending}>
                        <RotateCcw />
                        {t("admin.bulk.restore")}
                    </Button>
                    <Button type="button" variant="destructive" size="sm" onClick={() => setConfirmPurge(true)} disabled={bulk.pending}>
                        <Trash2 />
                        {t("admin.bulk.deleteForever")}
                    </Button>
                </BulkActionBar>
            ) : null}
            <ResourceTableV1
                rows={videos}
                columns={columns}
                getRowKey={(video) => video.id}
                initialSorting={[{ id: "trashed", desc: true }]}
                selection={canManage
                    ? {
                        selected: selection.selected,
                        onChange: selection.setSelected,
                        canSelect: (video) => !video.isProcessing,
                        rowLabel: (video) => video.title,
                    }
                    : undefined}
                empty={{
                    title: t("admin.trash.emptyTitle"),
                    description: t("admin.trash.emptyDescription", { days: TRASH_RETENTION_DAYS }),
                    icon: Trash2,
                }}
            />

            <Dialog open={Boolean(confirmTarget)} onOpenChange={(open) => { if (!open) setConfirmTarget(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("admin.trash.confirmTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("admin.trash.confirmBody", { title: confirmTarget?.title ?? "" })}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmTarget(null)} disabled={pending}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={onDeleteForever} disabled={pending}>
                            {pending ? t("admin.deleting") : t("admin.trash.deleteForever")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmPurge} onOpenChange={(open) => { if (!open && !bulk.pending) setConfirmPurge(false) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t(count === 1 ? "admin.bulk.purgeTitle.one" : "admin.bulk.purgeTitle.other", { count })}</DialogTitle>
                        <DialogDescription>{t("admin.bulk.purgeBody")}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmPurge(false)} disabled={bulk.pending}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" variant="destructive" onClick={onBulkPurge} disabled={bulk.pending || count === 0}>
                            <Trash2 />
                            {bulk.pending ? t("admin.deleting") : t("admin.bulk.deleteForever")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
