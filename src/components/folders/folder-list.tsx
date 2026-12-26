"use client"
import Link from "next/link"
import { FolderClosed, FolderLock, Plus, Trash2 } from "lucide-react"
import { ROUTES } from "@/lib/routes"
import { Button } from "@/components/ui/button"
import { FolderVisibility } from "@/lib/folder-visibility"
import { useI18n } from "@/components/i18n-provider"
import type { FolderRow } from "@/components/folders/folder-people"
import { PRIVACY_ICONS } from "@/components/folders/folder-privacy-choice"
import { FolderAccessDialog } from "@/components/folders/folder-access-dialog"

/** Folders list body: loading skeleton, empty or create-first state, or one row per folder with access and delete actions. */
export function FolderList({
    folders,
    isLoading,
    canCreate,
    onCreate,
    onChanged,
    onRequestDelete,
}: {
    folders: FolderRow[]
    isLoading: boolean
    canCreate: boolean
    onCreate: () => void
    onChanged: () => void
    onRequestDelete: (folder: FolderRow) => void
}) {
    const { t } = useI18n()

    if (isLoading) {
        return (
            <ul aria-label={t("media.folders.loading")} className="mt-8 divide-y border-y">
                {[0, 1, 2].map((index) => (
                    <li key={index} className="flex items-center gap-4 py-4">
                        <span className="h-10 w-10 animate-pulse rounded-lg bg-muted" />
                        <span className="flex-1 space-y-2">
                            <span className="block h-4 w-40 animate-pulse rounded bg-muted" />
                            <span className="block h-3 w-56 animate-pulse rounded bg-muted" />
                        </span>
                    </li>
                ))}
            </ul>
        )
    }

    if (folders.length === 0) {
        return canCreate ? (
            <button
                type="button"
                onClick={onCreate}
                className="mt-8 flex w-full flex-col items-start gap-4 rounded-2xl border-2 border-dashed px-6 py-12 text-left transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:px-10"
            >
                <span aria-hidden className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Plus size={20} />
                </span>
                <span>
                    <span className="block text-lg font-semibold">{t("media.folders.createFirst.title")}</span>
                    <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                        {t("media.folders.createFirst.body")}
                    </span>
                </span>
            </button>
        ) : (
            <div className="mt-8 rounded-2xl border px-6 py-12 sm:px-10">
                <p className="text-lg font-semibold">{t("media.folders.empty.title")}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t("media.folders.empty.body")}</p>
            </div>
        )
    }

    return (
        <ul className="mt-8 divide-y border-y">
            {folders.map((folder) => {
                const PrivacyIcon = PRIVACY_ICONS[folder.visibility]
                const showAccess = !folder.locked && (folder.canManage || folder.visibility === FolderVisibility.INVITATION)
                return (
                    <li key={folder.id} className="flex items-center gap-4 py-4">
                        <span
                            aria-hidden
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${folder.locked ? "border border-dashed text-muted-foreground" : "bg-muted text-foreground"}`}
                        >
                            {folder.locked ? <FolderLock size={18} /> : <FolderClosed size={18} />}
                        </span>
                        <div className="min-w-0 flex-1">
                            {folder.locked ? (
                                <p className="truncate font-medium text-muted-foreground">{folder.name}</p>
                            ) : (
                                <Link
                                    href={ROUTES.folder(folder.publicId)}
                                    className="block truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {folder.name}
                                </Link>
                            )}
                            <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                                {folder.locked ? (
                                    <span>{t("media.folders.notInFolder")}</span>
                                ) : (
                                    <>
                                        <span className="inline-flex items-center gap-1.5">
                                            <PrivacyIcon size={13} aria-hidden />
                                            {t(`folderVisibility.${folder.visibility}.label`)}
                                        </span>
                                        <span>{t(folder.videoCount === 1 ? "common.videoCount.one" : "common.videoCount.other", { count: folder.videoCount })}</span>
                                        {folder.visibility === FolderVisibility.INVITATION ? (
                                            <span>{t(folder.memberCount === 1 ? "media.folders.memberCount.one" : "media.folders.memberCount.other", { count: folder.memberCount })}</span>
                                        ) : null}
                                    </>
                                )}
                            </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                            {showAccess ? <FolderAccessDialog folder={folder} onChanged={onChanged} /> : null}
                            {folder.canDelete ? (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={t("media.folders.deleteLabel", { folder: folder.name })}
                                    onClick={() => onRequestDelete(folder)}
                                >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            ) : null}
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}
