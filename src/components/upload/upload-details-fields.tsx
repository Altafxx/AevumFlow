"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea";
import { Plus } from "lucide-react";
import { UseFormReturn, useWatch } from "react-hook-form"
import { z } from "zod";
import { uploadFormSchema } from "@/lib/schemas/video";
import { useI18n } from "@/components/i18n-provider";
import { TagsField } from "@/components/tags-field";

export interface UploadFolder {
    id: number;
    name: string;
}

export type UploadForm = UseFormReturn<z.input<typeof uploadFormSchema>, unknown, z.output<typeof uploadFormSchema>>;

export const NO_FOLDER = "none";

interface UploadDetailsFieldsProps {
    form: UploadForm;
    folders: UploadFolder[];
    isUploading: boolean;
    canCreateFolder: boolean;
    onFolderChange: (value: string) => void;
    onNewFolder: () => void;
}

/** Title, description, tags, and folder fields of the upload form, with the optional "New folder" button. */
export function UploadDetailsFields({ form, folders, isUploading, canCreateFolder, onFolderChange, onNewFolder }: UploadDetailsFieldsProps) {
    const { t } = useI18n();
    const watchedDescription = useWatch({ control: form.control, name: "description" }) ?? "";

    return (
        <>
            <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                    <FormItem>
                        <FormLabel>{t("upload.titleLabel")}</FormLabel>
                        <FormControl>
                            <Input placeholder={t("upload.titlePlaceholder")} maxLength={50} disabled={isUploading} {...field} />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                )}
            />

            <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                    <FormItem>
                        <FormLabel>{t("upload.descriptionLabel")}</FormLabel>
                        <FormControl>
                            <Textarea
                                placeholder={t("upload.descriptionPlaceholder")}
                                className="min-h-24 resize-y"
                                disabled={isUploading}
                                {...field}
                            />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                )}
            />

            <FormField
                control={form.control}
                name="tags"
                render={({ field }) => (
                    <FormItem>
                        <TagsField
                            id="upload-tags"
                            value={field.value ?? ""}
                            onChange={field.onChange}
                            description={watchedDescription}
                            disabled={isUploading}
                        />
                        <FormMessage />
                    </FormItem>
                )}
            />

            <FormField
                control={form.control}
                name="folder"
                render={({ field }) => (
                    <FormItem>
                        <div className="flex items-center justify-between gap-2">
                            <FormLabel>{t("upload.folderLabel")}</FormLabel>
                            {canCreateFolder ? (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="-my-1 h-7 px-2 text-muted-foreground"
                                    disabled={isUploading}
                                    onClick={onNewFolder}
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    {t("upload.newFolder")}
                                </Button>
                            ) : null}
                        </div>
                        <Select
                            value={field.value ? field.value : NO_FOLDER}
                            onValueChange={onFolderChange}
                            disabled={isUploading}
                        >
                            <FormControl>
                                <SelectTrigger className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                                <SelectItem value={NO_FOLDER}>{t("upload.noFolder")}</SelectItem>
                                {folders.map((folder) => (
                                    <SelectItem key={folder.id} value={folder.id.toString()}>
                                        {folder.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                )}
            />
        </>
    );
}
