"use client";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form"
import { LoaderPinwheel, Upload as UploadIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useFormState, useWatch } from "react-hook-form"
import { z } from "zod";
import { fetchMaxUploadSizeMb } from "@/app/action/settings";
import { createUploadFormSchema, uploadFormSchema } from "@/lib/schemas/video";
import { DEFAULT_MAX_UPLOAD_SIZE_MB } from "@/lib/upload-limit";
import { postVideoUpload } from "@/components/upload/upload-request";
import { fetchFolders } from "@/app/action/folder";
import { useRouter } from 'next/navigation'
import { useI18n } from "@/components/i18n-provider";
import { AllowedUserIdsField, VisibilityChoice } from "@/components/visibility-choice";
import { DEFAULT_VIDEO_VISIBILITY, VideoVisibility } from "@/lib/video-visibility";
import { ensurePlaceholderThumbnail } from "@/lib/draw-placeholder-thumbnail";
import { beginActiveUpload, hasActiveUpload, subscribeActiveUploads } from "@/lib/active-upload";
import { fetchWorkspaceNav } from "@/app/action/workspace-settings";
import { titleFromFileName } from "@/components/upload/upload-helpers";
import { UploadDropZone } from "@/components/upload/upload-drop-zone";
import { NO_FOLDER, UploadDetailsFields, UploadFolder } from "@/components/upload/upload-details-fields";
import { NewFolderDialog } from "@/components/upload/new-folder-dialog";
import { UploadBlocked, UploadLoading } from "@/components/upload/upload-blocked";

/** Video upload page for users with upload permission in the current workspace, supporting folder creation and audience selection. */
export default function Upload() {
    const { t } = useI18n();
    const [folders, setFolders] = useState<UploadFolder[]>([]);
    const [isUploading, setIsUploading] = useState<boolean>(false);
    const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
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

    const addCreatedFolder = (folder: UploadFolder) => {
        setFolders((current) => [folder, ...current]);
        form.setValue("folder", folder.id.toString());
    };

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
                postVideoUpload(
                    {
                        title,
                        video: video[0],
                        description,
                        folder: folder || undefined,
                        visibility,
                        allowedUsers: visibility === VideoVisibility.PRIVATE ? allowedUsers : [],
                        tags,
                    },
                    (status) => t("upload.requestFailed", { status }),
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

    if (!access) return <UploadLoading />

    if (!access.canUpload) return <UploadBlocked workspaceName={access.workspaceName} />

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
                    <UploadDropZone
                        previewUrl={previewUrl}
                        selectedFile={selectedFile}
                        isUploading={isUploading}
                        videoError={videoError}
                        onChooseFiles={chooseFiles}
                        onClear={clearSelectedFile}
                    />

                    <div className="min-w-0 space-y-6">
                        <UploadDetailsFields
                            form={form}
                            folders={folders}
                            isUploading={isUploading}
                            canCreateFolder={access.canCreateFolder}
                            onFolderChange={chooseFolder}
                            onNewFolder={() => setIsDialogOpen(true)}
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

            <NewFolderDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} onCreated={addCreatedFolder} />
        </main>
    );
}
