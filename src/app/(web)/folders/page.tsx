"use client";
import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Folder as FolderIcon, Trash2, Loader2, Video, Lock, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
    addFolderMember,
    createFolder,
    deleteFolder,
    fetchFolderMembers,
    fetchFoldersWithStats,
    removeFolderMember,
    updateFolderVisibility,
} from "@/app/action/folder";
import {
    DEFAULT_FOLDER_VISIBILITY,
    FOLDER_VISIBILITY_OPTIONS,
    FolderVisibility,
    formatFolderVisibility,
} from "@/lib/folder-visibility";
import { toast } from "sonner";

type FolderRow = Awaited<ReturnType<typeof fetchFoldersWithStats>>["folders"][number];
type MemberList = Exclude<Awaited<ReturnType<typeof fetchFolderMembers>>, { error: string }>;

function personLabel(person: { name: string | null; username?: string | null; email: string | null; id: string }) {
    if (person.username) {
        return person.name ? `${person.name} (@${person.username})` : `@${person.username}`
    }
    return person.name || person.email || person.id
}

function FolderPrivacyDialog({ folder, onChanged }: { folder: FolderRow; onChanged: () => void }) {
    const [open, setOpen] = useState(false)
    const [visibility, setVisibility] = useState<FolderVisibility>(folder.visibility)
    const [list, setList] = useState<MemberList | null>(null)
    const [picked, setPicked] = useState("")
    const [usernameInput, setUsernameInput] = useState("")
    const [busy, setBusy] = useState(false)
    const [confirmRemove, setConfirmRemove] = useState<MemberList["members"][number] | null>(null)

    const load = useCallback(async () => {
        const result = await fetchFolderMembers(folder.id)
        if ("error" in result) {
            toast.error(result.error)
            return
        }
        setList(result)
        setPicked("")
    }, [folder.id])

    const changeOpen = (next: boolean) => {
        setOpen(next)
        if (next) {
            setVisibility(folder.visibility)
            void load()
        }
    }

    const changeVisibility = async (next: FolderVisibility) => {
        setBusy(true)
        try {
            const result = await updateFolderVisibility(folder.id, next)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setVisibility(result.visibility)
            toast.success(`Privacy set to ${formatFolderVisibility(result.visibility)}`)
            onChanged()
        } finally {
            setBusy(false)
        }
    }

    const add = async (target?: string) => {
        const value = (target ?? picked).trim()
        if (!value) return
        setBusy(true)
        try {
            const result = await addFolderMember(folder.id, value)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Member invited")
            setUsernameInput("")
            await load()
            onChanged()
        } finally {
            setBusy(false)
        }
    }

    const remove = async () => {
        if (!confirmRemove) return
        setBusy(true)
        try {
            const result = await removeFolderMember(folder.id, confirmRemove.id)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success("Member removed")
            setConfirmRemove(null)
            await load()
            onChanged()
        } finally {
            setBusy(false)
        }
    }

    const selectedOption = FOLDER_VISIBILITY_OPTIONS.find((option) => option.value === visibility)

    return (
        <>
            <Dialog open={open} onOpenChange={changeOpen}>
                <DialogTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Privacy and members of ${folder.name}`}>
                        <Users className="h-4 w-4" />
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Privacy Settings — {folder.name}</DialogTitle>
                        <DialogDescription>
                            Control who in this workspace can access this folder and its folder-only videos.
                            {list && !list.canManage ? " Only the folder creator can change privacy or members." : ""}
                        </DialogDescription>
                    </DialogHeader>
                    {!list ? (
                        <div className="flex justify-center py-6">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor={`folder-privacy-${folder.id}`}>Privacy</Label>
                                <Select
                                    value={visibility}
                                    onValueChange={(value) => void changeVisibility(value as FolderVisibility)}
                                    disabled={!list.canManage || busy}
                                >
                                    <SelectTrigger id={`folder-privacy-${folder.id}`} aria-label="Folder privacy">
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
                                {selectedOption && (
                                    <p className="text-xs text-muted-foreground">{selectedOption.description}</p>
                                )}
                            </div>

                            {visibility === FolderVisibility.INVITATION && (
                                <div className="space-y-3 pt-1">
                                    <Label>Invited members (workspace only)</Label>
                                    <ul className="divide-y rounded-md border">
                                        {list.members.map((member) => (
                                            <li key={member.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium">{personLabel(member)}</p>
                                                    {member.isCreator && <p className="text-xs text-muted-foreground">Creator</p>}
                                                </div>
                                                {list.canManage && !member.isCreator && (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        aria-label={`Remove ${personLabel(member)}`}
                                                        onClick={() => setConfirmRemove(member)}
                                                    >
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                    {list.canManage && (
                                        <div className="space-y-2">
                                            <div className="flex gap-2">
                                                <Select value={picked} onValueChange={setPicked} disabled={list.candidates.length === 0 || busy}>
                                                    <SelectTrigger aria-label="Workspace member to invite">
                                                        <SelectValue placeholder={list.candidates.length === 0 ? "Everyone in the workspace is invited" : "Invite a workspace member"} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {list.candidates.map((person) => (
                                                            <SelectItem key={person.id} value={person.id}>{personLabel(person)}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Button type="button" onClick={() => void add()} disabled={!picked || busy}>
                                                    Invite
                                                </Button>
                                            </div>
                                            <div className="flex gap-2">
                                                <Input
                                                    placeholder="Or enter @username"
                                                    value={usernameInput}
                                                    onChange={(e) => setUsernameInput(e.target.value)}
                                                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void add(usernameInput))}
                                                    disabled={busy}
                                                />
                                                <Button type="button" variant="outline" onClick={() => void add(usernameInput)} disabled={!usernameInput.trim() || busy}>
                                                    Find &amp; Invite
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
            <Dialog open={confirmRemove != null} onOpenChange={(next) => !next && setConfirmRemove(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Remove this member?</DialogTitle>
                        <DialogDescription>
                            {confirmRemove ? personLabel(confirmRemove) : ""} will no longer see {folder.name} or its folder-only videos.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmRemove(null)} disabled={busy}>Cancel</Button>
                        <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
                            {busy ? "Removing…" : "Remove member"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

export default function Folders() {
    const [folders, setFolders] = useState<FolderRow[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [newFolderName, setNewFolderName] = useState("");
    const [newFolderVisibility, setNewFolderVisibility] = useState<FolderVisibility>(DEFAULT_FOLDER_VISIBILITY);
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
            toast.error("Failed to fetch folders");
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        const getFolders = async () => {
            await reload();
        };
        getFolders();
    }, [reload]);

    const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            void submitFolder();
        }
    };

    const submitFolder = async () => {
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
            toast.error("Could not create the folder");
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

    const selectedCreateOption = FOLDER_VISIBILITY_OPTIONS.find((option) => option.value === newFolderVisibility);

    return (
        <main className="flex flex-col min-h-screen py-24 px-4">
            <div className="max-w-7xl mx-auto w-full space-y-8">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-3xl font-bold">Folders</h1>
                        <p className="text-muted-foreground">
                            {workspaceName ? `Folders in ${workspaceName}` : "Manage your video folders"}
                        </p>
                    </div>
                    {canCreate && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                        <DialogTrigger asChild>
                            <Button type="button">
                                <Plus className="mr-2 h-4 w-4" />
                                New Folder
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Create Folder</DialogTitle>
                                <DialogDescription>
                                    Choose a name and who in this workspace can access the folder.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="space-y-2">
                                    <Label htmlFor="name">Folder Name</Label>
                                    <Input
                                        id="name"
                                        placeholder="Enter folder name"
                                        value={newFolderName}
                                        onChange={(e) => setNewFolderName(e.target.value)}
                                        onKeyDown={handleKeyPress}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="folder-create-privacy">Privacy Settings</Label>
                                    <Select
                                        value={newFolderVisibility}
                                        onValueChange={(value) => setNewFolderVisibility(value as FolderVisibility)}
                                    >
                                        <SelectTrigger id="folder-create-privacy">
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
                                    {selectedCreateOption && (
                                        <p className="text-xs text-muted-foreground">{selectedCreateOption.description}</p>
                                    )}
                                </div>
                            </div>
                            <DialogFooter>
                                <Button
                                    type="button"
                                    onClick={() => void submitFolder()}
                                >
                                    Create Folder
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>}
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center h-64">
                        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {folders.map((folder) => (
                            <div
                                key={folder.id}
                                className="group bg-card/50 backdrop-blur-xs hover:bg-card/80 border rounded-lg p-4 transition-all duration-300"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-2 bg-primary/10 rounded-lg">
                                            {folder.locked
                                                ? <Lock className="h-5 w-5 text-muted-foreground" />
                                                : <FolderIcon className="h-5 w-5 text-primary" />}
                                        </div>
                                        <div className="min-w-0">
                                            {folder.locked ? (
                                                <h3 className="font-medium truncate">{folder.name}</h3>
                                            ) : (
                                                <Link href={ROUTES.folder(folder.publicId)} className="block font-medium truncate hover:text-primary">
                                                    {folder.name}
                                                </Link>
                                            )}
                                            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                                {folder.locked ? (
                                                    <span>You are not a member</span>
                                                ) : (
                                                    <>
                                                        <span>{formatFolderVisibility(folder.visibility)}</span>
                                                        <span>•</span>
                                                        <div className="flex items-center gap-1">
                                                            <Video className="h-3 w-3" />
                                                            <span>{folder.videoCount} {folder.videoCount === 1 ? 'video' : 'videos'}</span>
                                                        </div>
                                                        {folder.visibility === FolderVisibility.INVITATION && (
                                                            <>
                                                                <span>•</span>
                                                                <span>{folder.memberCount} {folder.memberCount === 1 ? 'member' : 'members'}</span>
                                                            </>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center">
                                        {!folder.locked && (folder.isCreator || folder.visibility === FolderVisibility.INVITATION) && (
                                            <FolderPrivacyDialog folder={folder} onChanged={() => void reload()} />
                                        )}
                                        {folder.canDelete && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`Delete ${folder.name}`}
                                                onClick={() => setConfirmDelete(folder)}
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {folders.length === 0 && (
                            <div className="col-span-full text-center py-12 text-muted-foreground">
                                {canCreate ? "No folders found. Create one to get started." : "No folders found."}
                            </div>
                        )}
                    </div>
                )}
            </div>
            <Dialog open={confirmDelete != null} onOpenChange={(next) => !next && setConfirmDelete(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete this folder?</DialogTitle>
                        <DialogDescription>
                            {confirmDelete?.name} will be removed. Its videos move outside the folder, and videos shared only with this folder become private.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmDelete(null)} disabled={deleting}>Cancel</Button>
                        <Button variant="destructive" onClick={() => void removeFolder()} disabled={deleting}>
                            {deleting ? "Deleting…" : "Delete folder"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </main>
    );
}
