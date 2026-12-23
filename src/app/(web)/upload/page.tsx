"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
// import { FormDescription, } from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea";
import { LoaderPinwheel, Plus, Upload as UploadIcon, FileVideo, Folder as FolderIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod";
import { uploadFormSchema } from "@/lib/schemas/video";
import { uploadVideo } from "@/app/action/video";
import { createFolder, fetchFolders } from "@/app/action/folder";
import { useRouter } from 'next/navigation'
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { VisibilitySelect } from "@/components/visibility-select";
import { DEFAULT_VIDEO_VISIBILITY, VideoVisibility } from "@/lib/video-visibility";
import { DEFAULT_FOLDER_VISIBILITY, FOLDER_VISIBILITY_OPTIONS, FolderVisibility } from "@/lib/folder-visibility";
import { ensurePlaceholderThumbnail } from "@/lib/draw-placeholder-thumbnail";
import { beginActiveUpload, hasActiveUpload, subscribeActiveUploads } from "@/lib/active-upload";
import { fetchWorkspaceNav } from "@/app/action/workspace";

interface Folder {
    id: number;
    name: string;
}

export default function Upload() {
    const [folders, setFolders] = useState<Folder[]>([]);
    const [isFetch, setFetch] = useState<boolean>(false);
    const [isSelectDisabled, setSelectDisabled] = useState<boolean>(false);
    const [isUploading, setIsUploading] = useState<boolean>(false);
    const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
    const [newFolderVisibility, setNewFolderVisibility] = useState<FolderVisibility>(DEFAULT_FOLDER_VISIBILITY);
    const [selectedFolder, setSelectedFolder] = useState<string>(""); // Add this state
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [visibility, setVisibility] = useState<VideoVisibility>(DEFAULT_VIDEO_VISIBILITY);
    const [allowedUsers, setAllowedUsers] = useState<string[]>([]);
    const [newUser, setNewUser] = useState<string>("");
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

    const form = useForm<z.input<typeof uploadFormSchema>, unknown, z.output<typeof uploadFormSchema>>({
        resolver: zodResolver(uploadFormSchema),
        defaultValues: {
            title: "",
            folder: "", // Add default value for folder
        },
    })

    const videoRef = form.register("video");

    const clearSelectedFile = () => {
        setSelectedFile(null);
        // Reset the file input
        const fileInput = document.getElementById("video") as HTMLInputElement;
        if (fileInput) {
            fileInput.value = "";
        }
        // Reset the form field
        form.setValue("video", null as unknown as FileList);
    };

    useEffect(() => {
        const getFolders = async () => {
            if (!isFetch) {
                try {
                    const folderData = await fetchFolders();
                    if (Array.isArray(folderData) && folderData.length > 0) {
                        setFolders(folderData);
                    }

                    setFetch(true);
                } catch (error) {
                    setFetch(true);

                    console.error('Error fetching folders:', error);
                }
            }
        };
        getFolders();
    }, [isFetch]);

    const submitFolder = async (e: HTMLInputElement) => {
        try {
            const res = await createFolder(e.value, newFolderVisibility);

            if ("error" in res) {
                toast.error(res.error);
                return;
            }

            const newFolderId = res.folder.id.toString();
            setFolders([...folders, res.folder]);
            setSelectedFolder(newFolderId);
            form.setValue('folder', newFolderId);

            toast.success(res.message);
            setIsDialogOpen(false);
            setSelectDisabled(false);
            setNewFolderVisibility(DEFAULT_FOLDER_VISIBILITY);
            e.value = "";
        } catch {
            toast.error("Could not create the folder");
        }
    }

    const addUser = () => {
        if (newUser.trim() && !allowedUsers.includes(newUser.trim())) {
            setAllowedUsers([...allowedUsers, newUser.trim()]);
            setNewUser("");
        }
    };

    const removeUser = (userToRemove: string) => {
        setAllowedUsers(allowedUsers.filter(user => user !== userToRemove));
    };

    const onSubmit = async (data: z.infer<typeof uploadFormSchema>) => {
        if (hasActiveUpload()) return
        const { title, description, video, folder } = data;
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
                ).then((result) => {
                    if ("error" in result) throw new Error(result.error)
                    return router.refresh()
                }),
                {
                    loading: 'Uploading video...',
                    success: 'Video uploaded successfully',
                    error: (err) => `Upload failed: ${err.message}`
                }
            ).unwrap()

            form.resetField("video");
            clearSelectedFile();
        } catch (error) {
            console.error(error);
        } finally {
            finishUpload()
        }
    }

    const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const input = e.currentTarget;
            submitFolder(input);
        }
    };

    if (!access) {
        return (
            <main className="flex min-h-screen items-center justify-center py-24">
                <LoaderPinwheel className="animate-spin text-muted-foreground" />
            </main>
        )
    }

    if (!access.canUpload) {
        return (
            <main className="flex min-h-screen items-center justify-center py-24">
                <p className="text-muted-foreground">
                    {access.workspaceName
                        ? `You can view videos in ${access.workspaceName}, but you cannot upload to it.`
                        : "You can view videos, but you cannot upload them."}
                </p>
            </main>
        )
    }

    return (
        <main className="flex flex-col min-h-screen place-items-center py-24">
            <div className="max-w-2xl w-full space-y-8">
                <div className="text-center space-y-4">
                    <div className="h-20 w-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                        <UploadIcon size={32} className="text-primary" />
                    </div>
                    <h1 className="text-3xl font-bold">Upload Video</h1>
                    <p className="text-muted-foreground">
                        {access.workspaceName ? `Uploading to ${access.workspaceName}. ` : ""}Add details to help people discover your content.
                    </p>
                </div>

                <div className="bg-card/50 backdrop-blur-xs border rounded-lg p-6">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                            <FormField
                                control={form.control}
                                name="video"
                                render={() => (
                                    <FormItem>
                                        <FormLabel>Video File</FormLabel>
                                        <FormControl>
                                            <div className="border-2 border-dashed rounded-lg p-6 text-center hover:border-primary/50 transition-colors relative">
                                                {selectedFile && (
                                                    <Button
                                                        type="button"
                                                        variant={"ghost"}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            clearSelectedFile();
                                                        }}
                                                        className="absolute right-2 top-2 p-1.5 rounded-full aspect-square"
                                                    >
                                                        <X size={14} />
                                                    </Button>
                                                )}
                                                <Input
                                                    id="video"
                                                    type="file"
                                                    {...videoRef}
                                                    className="hidden"
                                                    onChange={(e) => {
                                                        videoRef.onChange(e);
                                                        setSelectedFile(e.target.files?.[0] || null);
                                                    }}
                                                />
                                                <label htmlFor="video" className="cursor-pointer space-y-2 flex flex-col items-center">
                                                    <FileVideo size={32} className="text-muted-foreground" />
                                                    {selectedFile ? (
                                                        <div className="space-y-1">
                                                            <div className="text-sm font-medium">
                                                                {selectedFile.name}
                                                            </div>
                                                            <div className="text-xs text-muted-foreground">
                                                                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="text-sm font-medium">
                                                                Drag and drop or click to upload
                                                            </div>
                                                            <div className="text-xs text-muted-foreground">
                                                                MP4, MOV, or WebM (Max 100MB)  {/* Changed from 10GB */}
                                                            </div>
                                                        </>
                                                    )}
                                                </label>
                                            </div>
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <div className="space-y-6">
                                <FormField
                                    control={form.control}
                                    name="title"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Title</FormLabel>
                                            <FormControl>
                                                <Input placeholder="Give your video a title" {...field} />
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
                                            <FormLabel>Description</FormLabel>
                                            <FormControl>
                                                <Textarea
                                                    placeholder="Tell viewers about your video"
                                                    className="resize-none"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="folder"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Folder</FormLabel>
                                            <FormControl>
                                                <Select
                                                    value={selectedFolder || field.value}
                                                    onValueChange={(value) => {
                                                        setSelectedFolder(value);
                                                        field.onChange(value);
                                                    }}
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select a folder">
                                                            {folders.find(f => f.id.toString() === (selectedFolder || field.value))?.name || "Select a folder"}
                                                        </SelectValue>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {folders.map((folder) => (
                                                            <SelectItem
                                                                key={folder.id}
                                                                value={folder.id.toString()}
                                                                disabled={isSelectDisabled}
                                                            >
                                                                <div className="flex items-center gap-2">
                                                                    <FolderIcon size={16} />
                                                                    {folder.name}
                                                                </div>
                                                            </SelectItem>
                                                        ))}
                                                        {folders.length === 0 && (
                                                            <SelectItem value="0" disabled>No folders available</SelectItem>
                                                        )}
                                                        <Separator className="my-2" />
                                                        <Dialog
                                                            open={isDialogOpen}
                                                            onOpenChange={(open) => {
                                                                setIsDialogOpen(open);
                                                                setSelectDisabled(open);
                                                            }}
                                                        >
                                                            <DialogTrigger asChild>
                                                                <Button type="button" variant="ghost" className="w-full">
                                                                    <Plus className="mr-2 h-4 w-4" />
                                                                    Create folder
                                                                </Button>
                                                            </DialogTrigger>
                                                            <DialogContent>
                                                                <DialogHeader>
                                                                    <DialogTitle>Create Folder</DialogTitle>
                                                                    <DialogDescription>
                                                                        Create a new folder to organize your videos
                                                                    </DialogDescription>
                                                                </DialogHeader>
                                                                <div className="space-y-4 py-4">
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="name">Folder Name</Label>
                                                                        <Input
                                                                            id="name"
                                                                            placeholder="Enter folder name"
                                                                            onKeyDown={handleKeyPress}
                                                                        />
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="upload-folder-privacy">Privacy Settings</Label>
                                                                        <Select
                                                                            value={newFolderVisibility}
                                                                            onValueChange={(value) => setNewFolderVisibility(value as FolderVisibility)}
                                                                        >
                                                                            <SelectTrigger id="upload-folder-privacy">
                                                                                <SelectValue />
                                                                            </SelectTrigger>
                                                                            <SelectContent>
                                                                                {FOLDER_VISIBILITY_OPTIONS.map((option) => (
                                                                                    <SelectItem key={option.value} value={option.value}>
                                                                                        {option.label}
                                                                                    </SelectItem>
                                                                                ))}
                                                                            </SelectContent>
                                                                        </Select>
                                                                        <p className="text-xs text-muted-foreground">
                                                                            {FOLDER_VISIBILITY_OPTIONS.find((option) => option.value === newFolderVisibility)?.description}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <DialogFooter>
                                                                    <Button
                                                                        type="button"
                                                                        onClick={() => submitFolder(document.getElementById("name") as HTMLInputElement)}
                                                                    >
                                                                        Create Folder
                                                                    </Button>
                                                                </DialogFooter>
                                                            </DialogContent>
                                                        </Dialog>
                                                    </SelectContent>
                                                </Select>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                {/* Privacy Settings */}
                                <div className="space-y-4 p-4 border rounded-lg bg-card/50">
                                    <h3 className="text-lg font-medium">Privacy Settings</h3>

                                    <div className="space-y-2">
                                        <Label htmlFor="upload-visibility">Who can watch</Label>
                                        <VisibilitySelect
                                            id="upload-visibility"
                                            value={visibility}
                                            onChange={setVisibility}
                                            inFolder={Boolean(selectedFolder)}
                                        />
                                    </div>

                                    {visibility === VideoVisibility.PRIVATE && (
                                        <div className="space-y-4">
                                            <Label>Also allow these user IDs</Label>
                                            <div className="flex gap-2">
                                                <Input
                                                    placeholder="Enter a user ID"
                                                    value={newUser}
                                                    onChange={(e) => setNewUser(e.target.value)}
                                                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addUser())}
                                                />
                                                <Button type="button" onClick={addUser} size="sm" aria-label="Add user">
                                                    <Plus className="h-4 w-4" />
                                                </Button>
                                            </div>

                                            {allowedUsers.length > 0 && (
                                                <div className="space-y-2">
                                                    <div className="flex flex-wrap gap-2">
                                                        {allowedUsers.map((user) => (
                                                            <Badge key={user} variant="secondary" className="flex items-center gap-1">
                                                                {user}
                                                                <X
                                                                    className="h-3 w-3 cursor-pointer"
                                                                    onClick={() => removeUser(user)}
                                                                />
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <Button
                                type="submit"
                                disabled={isUploading}
                                className="w-full"
                            >
                                {isUploading ? (
                                    <>
                                        <LoaderPinwheel className="mr-2 h-4 w-4 animate-spin" />
                                        Uploading...
                                    </>
                                ) : (
                                    <>
                                        <UploadIcon className="mr-2 h-4 w-4" />
                                        Upload Video
                                    </>
                                )}
                            </Button>
                        </form>
                    </Form>
                </div>
            </div>
        </main>
    );
}
