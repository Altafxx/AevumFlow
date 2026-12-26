"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { toast } from "sonner";
import { createFolder } from "@/app/action/folder";
import { useI18n } from "@/components/i18n-provider";
import { DEFAULT_FOLDER_VISIBILITY, FOLDER_VISIBILITY_OPTIONS, FolderVisibility } from "@/lib/folder-visibility";
import { UploadFolder } from "@/components/upload/upload-details-fields";

interface NewFolderDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreated: (folder: UploadFolder) => void;
}

/** Dialog that creates a folder (name and privacy) from the upload page and reports it through `onCreated`. */
export function NewFolderDialog({ open, onOpenChange, onCreated }: NewFolderDialogProps) {
    const { t } = useI18n();
    const [newFolderName, setNewFolderName] = useState("");
    const [newFolderVisibility, setNewFolderVisibility] = useState<FolderVisibility>(DEFAULT_FOLDER_VISIBILITY);
    const [isCreatingFolder, setIsCreatingFolder] = useState(false);

    /** Creates the folder, hands it to the parent, and closes and resets the dialog on success. */
    const submitFolder = async () => {
        try {
            setIsCreatingFolder(true);
            const res = await createFolder(newFolderName, newFolderVisibility);
            if ("error" in res) {
                toast.error(res.error);
                return;
            }
            onCreated(res.folder);
            toast.success(res.message);
            onOpenChange(false);
            setNewFolderName("");
            setNewFolderVisibility(DEFAULT_FOLDER_VISIBILITY);
        } catch {
            toast.error(t("upload.folderDialog.failed"));
        } finally {
            setIsCreatingFolder(false);
        }
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next);
                if (!next) {
                    setNewFolderName("");
                    setNewFolderVisibility(DEFAULT_FOLDER_VISIBILITY);
                }
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("upload.newFolder")}</DialogTitle>
                    <DialogDescription>
                        {t("upload.folderDialog.description")}
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void submitFolder();
                    }}
                >
                    <div className="space-y-2">
                        <Label htmlFor="upload-new-folder-name">{t("upload.folderDialog.name")}</Label>
                        <Input
                            id="upload-new-folder-name"
                            placeholder={t("upload.folderDialog.namePlaceholder")}
                            value={newFolderName}
                            onChange={(event) => setNewFolderName(event.target.value)}
                            autoFocus
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="upload-folder-privacy">{t("upload.folderDialog.privacy")}</Label>
                        <Select
                            value={newFolderVisibility}
                            onValueChange={(value) => setNewFolderVisibility(value as FolderVisibility)}
                        >
                            <SelectTrigger id="upload-folder-privacy" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {FOLDER_VISIBILITY_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                        {t(`folderVisibility.${option.value}.label`)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                            {t(`folderVisibility.${newFolderVisibility}.description`)}
                        </p>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isCreatingFolder}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="submit" disabled={isCreatingFolder || !newFolderName.trim()}>
                            {isCreatingFolder ? t("upload.folderDialog.creating") : t("upload.folderDialog.create")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
