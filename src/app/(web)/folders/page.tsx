"use client";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createFolder, deleteFolder, fetchFoldersWithStats } from "@/app/action/folder";
import { DEFAULT_FOLDER_VISIBILITY, FolderVisibility } from "@/lib/folder-visibility";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "sonner";
import type { FolderRow } from "@/components/folders/folder-people";
import { FolderList } from "@/components/folders/folder-list";
import { CreateFolderDialog, DeleteFolderDialog } from "@/components/folders/folder-dialogs";

/** Workspace folders management page for listing, creating, sharing, and deleting folders in the current workspace. */
export default function Folders() {
    const { t } = useI18n();
    const [folders, setFolders] = useState<FolderRow[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [newFolderName, setNewFolderName] = useState("");
    const [newFolderVisibility, setNewFolderVisibility] = useState<FolderVisibility>(DEFAULT_FOLDER_VISIBILITY);
    const [creating, setCreating] = useState(false);
    const [canCreate, setCanCreate] = useState(false);
    const [workspaceName, setWorkspaceName] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<FolderRow | null>(null);
    const [deleting, setDeleting] = useState(false);

    const reload = useCallback(async () => {
        try {
            const folderData = await fetchFoldersWithStats();
            setFolders(folderData.folders);
            setCanCreate(folderData.canCreate);
            setWorkspaceName(folderData.workspace?.name ?? null);
        } catch (error) {
            console.error('Error fetching folders:', error);
            toast.error(t("media.folders.loadFailed"));
        } finally {
            setIsLoading(false);
        }
    }, [t]);

    useEffect(() => {
        const getFolders = async () => {
            await reload();
        };
        getFolders();
    }, [reload]);

    const submitFolder = async () => {
        if (!newFolderName.trim()) return
        setCreating(true)
        try {
            const res = await createFolder(newFolderName, newFolderVisibility);
            if ("error" in res) {
                toast.error(res.error);
                return;
            }
            toast.success(res.message);
            setIsDialogOpen(false);
            setNewFolderName("");
            setNewFolderVisibility(DEFAULT_FOLDER_VISIBILITY);
            await reload();
        } catch {
            toast.error(t("upload.folderDialog.failed"));
        } finally {
            setCreating(false)
        }
    };

    const removeFolder = async () => {
        if (!confirmDelete) return
        setDeleting(true)
        try {
            const result = await deleteFolder(confirmDelete.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setFolders(folders.filter((item) => item.id !== confirmDelete.id))
            toast.success(result.message)
            setConfirmDelete(null)
        } finally {
            setDeleting(false)
        }
    }

    return (
        <main className="relative isolate mx-auto w-full max-w-5xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                <div className="min-w-0">
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("menu.folders")}</h1>
                    <p className="mt-2 max-w-[60ch] text-muted-foreground">
                        {workspaceName ? `${t("media.folders.subtitleWorkspace", { workspace: workspaceName })} ` : ""}{t("media.folders.subtitle")}
                    </p>
                </div>
                {canCreate && folders.length > 0 ? (
                    <Button type="button" onClick={() => setIsDialogOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden />
                        {t("upload.newFolder")}
                    </Button>
                ) : null}
            </header>

            <FolderList
                folders={folders}
                isLoading={isLoading}
                canCreate={canCreate}
                onCreate={() => setIsDialogOpen(true)}
                onChanged={() => void reload()}
                onRequestDelete={setConfirmDelete}
            />

            <CreateFolderDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                name={newFolderName}
                onNameChange={setNewFolderName}
                visibility={newFolderVisibility}
                onVisibilityChange={setNewFolderVisibility}
                creating={creating}
                onSubmit={() => void submitFolder()}
            />

            <DeleteFolderDialog
                folder={confirmDelete}
                deleting={deleting}
                onCancel={() => setConfirmDelete(null)}
                onConfirm={() => void removeFolder()}
            />
        </main>
    );
}
