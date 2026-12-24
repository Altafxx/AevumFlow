"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea";
import { FileVideo, LoaderPinwheel, Plus, RefreshCw, Trash2, Upload as UploadIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useFormState, useWatch } from "react-hook-form"
import { z } from "zod";
import { fetchMaxUploadSizeMb } from "@/app/action/settings";
import { createUploadFormSchema, uploadFormSchema } from "@/lib/schemas/video";
import { DEFAULT_MAX_UPLOAD_SIZE_MB } from "@/lib/upload-limit";
import { uploadVideo } from "@/app/action/video";
import { createFolder, fetchFolders } from "@/app/action/folder";
import { useRouter } from 'next/navigation'
import Link from "next/link";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/i18n-provider";
import { localizeFormError } from "@/lib/i18n/form-errors";
import { AllowedUserIdsField, VisibilityChoice } from "@/components/visibility-choice";
import { TagsField } from "@/components/tags-field";
import { DEFAULT_VIDEO_VISIBILITY, VideoVisibility } from "@/lib/video-visibility";
import { DEFAULT_FOLDER_VISIBILITY, FOLDER_VISIBILITY_OPTIONS, FolderVisibility } from "@/lib/folder-visibility";
import { ensurePlaceholderThumbnail } from "@/lib/draw-placeholder-thumbnail";
import { beginActiveUpload, hasActiveUpload, subscribeActiveUploads } from "@/lib/active-upload";
import { fetchWorkspaceNav } from "@/app/action/workspace";
import { ROUTES } from "@/lib/routes";

interface Folder {
    id: number;
    name: string;
}

const NO_FOLDER = "none";

function openFilePicker() {
    document.getElementById("video")?.click();
}

function formatSize(bytes: number) {
    return bytes >= 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function titleFromFileName(name: string) {
    return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
}

/** Video upload page for users with upload permission in the current workspace, supporting folder creation and audience selection. */
export default function Upload() {
    const { t, locale } = useI18n();
    const [folders, setFolders] = useState<Folder[]>([]);
    const [isUploading, setIsUploading] = useState<boolean>(false);
    const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
    const [newFolderName, setNewFolderName] = useState("");
    const [newFolderVisibility, setNewFolderVisibility] = useState<FolderVisibility>(DEFAULT_FOLDER_VISIBILITY);
    const [isCreatingFolder, setIsCreatingFolder] = useState(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [visibility, setVisibility] = useState<VideoVisibility>(DEFAULT_VIDEO_VISIBILITY);
    const [allowedUsers, setAllowedUsers] = useState<string[]>([]);
    const router = useRouter();
    const [access, setAccess] = useState<{ canUpload: boolean; canCreateFolder: boolean; workspaceName: string | null } | null>(null);

    useEffect(() => subscribeActiveUploads(setIsUploading), []);

    useEffect(() => {
        fetchWorkspaceNav()
            .then((nav) => setAccess({
                canUpload: nav?.canUpload ?? false,
                canCreateFolder: nav?.canCreateFolder ?? false,
                workspaceName: nav?.current.name ?? null,
            }))
            .catch(() => setAccess({ canUpload: false, canCreateFolder: false, workspaceName: null }));
    }, []);

    const [maxUploadSizeMb, setMaxUploadSizeMb] = useState(DEFAULT_MAX_UPLOAD_SIZE_MB);

    useEffect(() => {
        fetchFolders()
            .then((folderData) => {
                if (Array.isArray(folderData)) setFolders(folderData);
            })
            .catch((error) => console.error("Error fetching folders:", error));
        fetchMaxUploadSizeMb()
            .then((limit) => {
                if (typeof limit === "number" && limit > 0) setMaxUploadSizeMb(limit);
            })
            .catch((error) => console.error("Error fetching upload limit:", error));
    }, []);

    const previewUrl = useMemo(() => (selectedFile ? URL.createObjectURL(selectedFile) : null), [selectedFile]);
    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

    const activeUploadFormSchema = useMemo(() => createUploadFormSchema(maxUploadSizeMb), [maxUploadSizeMb]);

    const form = useForm<z.input<typeof uploadFormSchema>, unknown, z.output<typeof uploadFormSchema>>({
        resolver: zodResolver(activeUploadFormSchema),
        defaultValues: {
            title: "",
            description: "",
            tags: "",
            folder: "",
        },
    })

    useEffect(() => {
        form.register("video");
    }, [form]);
    const selectedFolder = useWatch({ control: form.control, name: "folder" }) ?? "";
    const watchedDescription = useWatch({ control: form.control, name: "description" }) ?? "";
    const { errors } = useFormState({ control: form.control, name: "video" });
    const videoError = errors.video?.message;

    const chooseFiles = (files: FileList | null) => {
        const file = files?.[0] ?? null;
        if (!files || !file) return;
        form.setValue("video", files, { shouldValidate: true });
        setSelectedFile(file);
        if (!form.getValues("title")) {
            form.setValue("title", titleFromFileName(file.name), { shouldValidate: true });
        }
    };

    const clearSelectedFile = () => {
        setSelectedFile(null);
        const input = document.getElementById("video") as HTMLInputElement | null;
        if (input) input.value = "";
        form.setValue("video", null as unknown as FileList);
    };

    const chooseFolder = (value: string) => {
        const folder = value === NO_FOLDER ? "" : value;
        form.setValue("folder", folder);
        if (!folder && visibility === VideoVisibility.FOLDER) setVisibility(DEFAULT_VIDEO_VISIBILITY);
    };

    const submitFolder = async () => {
        try {
            setIsCreatingFolder(true);
            const res = await createFolder(newFolderName, newFolderVisibility);
            if ("error" in res) {
                toast.error(res.error);
                return;
            }
            setFolders((current) => [res.folder, ...current]);
            form.setValue("folder", res.folder.id.toString());
            toast.success(res.message);
            setIsDialogOpen(false);
            setNewFolderName("");
            setNewFolderVisibility(DEFAULT_FOLDER_VISIBILITY);
        } catch {
            toast.error(t("upload.folderDialog.failed"));
        } finally {
            setIsCreatingFolder(false);
        }
    }

    const onSubmit = async (data: z.infer<typeof uploadFormSchema>) => {
        if (hasActiveUpload()) return
        const { title, description, tags, video, folder } = data;
        const finishUpload = beginActiveUpload()

        try {
            try {
                await ensurePlaceholderThumbnail();
            } catch (error) {
                console.error("Could not create the placeholder thumbnail", error);
            }

            await toast.promise(
                uploadVideo(
                    title,
                    video[0],
                    description,
                    folder || undefined,
                    visibility,
                    visibility === VideoVisibility.PRIVATE ? allowedUsers : [],
                    tags,
                ).then((result) => {
                    if ("error" in result) throw new Error(result.error)
                    return router.refresh()
                }),
                {
                    loading: t("upload.uploading"),
                    success: t("upload.done"),
                    error: (err) => t("upload.failed", { message: err.message })
                }
            ).unwrap()

            form.reset({ title: "", description: "", tags: "", folder: data.folder ?? "" });
            clearSelectedFile();
        } catch (error) {
            console.error(error);
        } finally {
            finishUpload()
        }
    }

    if (!access) {
        return (
            <main className="flex min-h-[60vh] items-center justify-center py-24">
                <LoaderPinwheel className="animate-spin text-muted-foreground" aria-label={t("upload.loading")} />
            </main>
        )
    }

    if (!access.canUpload) {
        return (
            <main className="relative isolate mx-auto w-full max-w-xl pb-24 pt-16 sm:pt-24">
                <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
                <h1 className="text-3xl font-bold tracking-tight">{t("upload.blocked.title")}</h1>
                <p className="mt-3 text-muted-foreground">
                    {access.workspaceName
                        ? t("upload.blocked.workspace", { workspace: access.workspaceName })
                        : t("upload.blocked.generic")}
                </p>
                <Button asChild variant="outline" className="mt-6">
                    <Link href={ROUTES.home}>{t("upload.blocked.back")}</Link>
                </Button>
            </main>
        )
    }

    return (
        <main className="relative isolate mx-auto w-full max-w-6xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <header>
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("upload.title")}</h1>
                <p className="mt-2 text-muted-foreground">
                    {access.workspaceName ? <>{t("upload.to")} <span className="font-medium text-foreground">{access.workspaceName}</span>. </> : null}
                    {t("upload.limits", { size: maxUploadSizeMb })}
                </p>
            </header>

            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
                    <div className="min-w-0">
                        <input
                            id="video"
                            type="file"
                            accept="video/*"
                            className="sr-only"
                            tabIndex={-1}
                            aria-hidden
                            onChange={(event) => chooseFiles(event.target.files)}
                        />

                        <div
                            onDragOver={(event) => {
                                event.preventDefault();
                                if (!isUploading) setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={(event) => {
                                event.preventDefault();
                                setIsDragging(false);
                                if (!isUploading) chooseFiles(event.dataTransfer.files);
                            }}
                            className={`relative aspect-video overflow-hidden rounded-xl bg-[#1B1F3A] text-white shadow-[0_30px_60px_-30px_rgba(27,31,58,0.6)] ring-2 transition-[box-shadow] ${isDragging ? "ring-[#F5A524]" : videoError ? "ring-destructive" : "ring-transparent"}`}
                        >
                            {previewUrl ? (
                                <video
                                    key={previewUrl}
                                    src={previewUrl}
                                    controls={!isUploading}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="h-full w-full bg-black object-contain"
                                />
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => openFilePicker()}
                                    className="group flex h-full w-full flex-col items-center justify-center gap-4 px-6 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F5A524]"
                                >
                                    <span className="flex size-16 items-center justify-center rounded-full bg-white/10 transition-colors group-hover:bg-white/15">
                                        <FileVideo size={28} aria-hidden />
                                    </span>
                                    <span>
                                        <span className="block text-lg font-semibold">
                                            {isDragging ? t("upload.drop.dragging") : t("upload.drop.idle")}
                                        </span>
                                        <span className="mt-1 block text-sm text-white/70">{t("upload.drop.choose")}</span>
                                    </span>
                                </button>
                            )}

                            {isUploading ? (
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A] to-transparent px-5 pb-5 pt-16">
                                    <p className="text-sm font-medium">{t("upload.uploading")}</p>
                                    <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
                                        <div className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        {selectedFile ? (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                <p className="min-w-0 text-sm">
                                    <span className="block truncate font-medium">{selectedFile.name}</span>
                                    <span className="text-muted-foreground">{formatSize(selectedFile.size)}</span>
                                </p>
                                <div className="flex gap-2">
                                    <Button type="button" variant="outline" size="sm" disabled={isUploading} onClick={() => openFilePicker()}>
                                        <RefreshCw className="h-4 w-4" />
                                        {t("upload.replace")}
                                    </Button>
                                    <Button type="button" variant="ghost" size="sm" disabled={isUploading} onClick={clearSelectedFile}>
                                        <Trash2 className="h-4 w-4" />
                                        {t("common.remove")}
                                    </Button>
                                </div>
                            </div>
                        ) : null}
                        {videoError ? <p role="alert" className="mt-3 text-sm text-destructive">{localizeFormError(String(videoError), locale)}</p> : null}
                    </div>

                    <div className="min-w-0 space-y-6">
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
                                        {access.canCreateFolder ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="-my-1 h-7 px-2 text-muted-foreground"
                                                disabled={isUploading}
                                                onClick={() => setIsDialogOpen(true)}
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                {t("upload.newFolder")}
                                            </Button>
                                        ) : null}
                                    </div>
                                    <Select
                                        value={field.value ? field.value : NO_FOLDER}
                                        onValueChange={chooseFolder}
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

                        <fieldset className="space-y-3" disabled={isUploading}>
                            <legend className="mb-2 text-sm font-medium">{t("visibility.whoCanWatch")}</legend>
                            <VisibilityChoice
                                name="upload-visibility"
                                value={visibility}
                                onChange={setVisibility}
                                inFolder={Boolean(selectedFolder)}
                                disabled={isUploading}
                            />
                            {visibility === VideoVisibility.PRIVATE && (
                                <AllowedUserIdsField id="upload-allow-user" value={allowedUsers} onChange={setAllowedUsers} />
                            )}
                        </fieldset>

                        <Button type="submit" disabled={isUploading} className="w-full">
                            {isUploading ? (
                                <>
                                    <LoaderPinwheel className="h-4 w-4 animate-spin" />
                                    {t("upload.uploading")}
                                </>
                            ) : (
                                <>
                                    <UploadIcon className="h-4 w-4" />
                                    {t("upload.submit")}
                                </>
                            )}
                        </Button>
                    </div>
                </form>
            </Form>

            <Dialog
                open={isDialogOpen}
                onOpenChange={(open) => {
                    setIsDialogOpen(open);
                    if (!open) {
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
                            <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)} disabled={isCreatingFolder}>
                                {t("common.cancel")}
                            </Button>
                            <Button type="submit" disabled={isCreatingFolder || !newFolderName.trim()}>
                                {isCreatingFolder ? t("upload.folderDialog.creating") : t("upload.folderDialog.create")}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </main>
    );
}
