"use client";
import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, FolderClosed, FolderLock, Trash2, Loader2, Lock, Users, UserPlus, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
    addFolderMember,
    createFolder,
    deleteFolder,
    fetchFolderMembers,
    fetchFoldersWithStats,
    removeFolderMember,
    setFolderMemberRole,
    updateFolderVisibility,
} from "@/app/action/folder";
import { FolderMemberRole, formatFolderMemberRole } from "@/lib/folder-roles";
import {
    DEFAULT_FOLDER_VISIBILITY,
    FOLDER_VISIBILITY_OPTIONS,
    FolderVisibility,
    formatFolderVisibility,
} from "@/lib/folder-visibility";
import { toast } from "sonner";

type FolderRow = Awaited<ReturnType<typeof fetchFoldersWithStats>>["folders"][number];
type MemberList = Exclude<Awaited<ReturnType<typeof fetchFolderMembers>>, { error: string }>;

const PRIVACY_ICONS: Record<FolderVisibility, LucideIcon> = {
    [FolderVisibility.WORKSPACE]: Users,
    [FolderVisibility.INVITATION]: UserPlus,
    [FolderVisibility.PRIVATE]: Lock,
}

function personLabel(person: { name: string | null; username?: string | null; email: string | null; id: string }) {
    if (person.username) {
        return person.name ? `${person.name} (@${person.username})` : `@${person.username}`
    }
    return person.name || person.email || person.id
}

function count(value: number, noun: string) {
    return `${value} ${value === 1 ? noun : `${noun}s`}`
}

function PrivacyChoice({
    name,
    value,
    onChange,
    disabled,
}: {
    name: string
    value: FolderVisibility
    onChange: (next: FolderVisibility) => void
    disabled?: boolean
}) {
    return (
        <div role="radiogroup" aria-label="Who can access this folder" className="space-y-2">
            {FOLDER_VISIBILITY_OPTIONS.map((option) => {
                const Icon = PRIVACY_ICONS[option.value]
                const checked = option.value === value
                return (
                    <label
                        key={option.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${checked ? "border-primary bg-primary/5" : "hover:bg-muted/50"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={checked}
                            disabled={disabled}
                            onChange={() => onChange(option.value)}
                            className="sr-only"
                        />
                        <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${checked ? "text-primary" : "text-muted-foreground"}`} />
                        <span className="min-w-0">
                            <span className="block text-sm font-medium">{option.label}</span>
                            <span className="block text-sm text-muted-foreground">{option.description}</span>
                        </span>
                    </label>
                )
            })}
        </div>
    )
}

function FolderAccessDialog({ folder, onChanged }: { folder: FolderRow; onChanged: () => void }) {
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

    const add = async (target?: string, role: FolderMemberRole = FolderMemberRole.MEMBER) => {
        const value = (target ?? picked).trim()
        if (!value) return
        setBusy(true)
        try {
            const result = await addFolderMember(folder.id, value, role)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(role === FolderMemberRole.ADMIN ? "Folder admin added" : "Member invited")
            setUsernameInput("")
            await load()
            onChanged()
        } finally {
            setBusy(false)
        }
    }

    const changeMemberRole = async (userId: string, role: FolderMemberRole) => {
        setBusy(true)
        try {
            const result = await setFolderMemberRole(folder.id, userId, role)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(`Role set to ${formatFolderMemberRole(result.role)}`)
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

    return (
        <>
            <Button
                variant="ghost"
                size="sm"
                aria-label={`Access to ${folder.name}`}
                onClick={() => changeOpen(true)}
            >
                <Users className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Access</span>
            </Button>
            <Dialog open={open} onOpenChange={changeOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Who can access {folder.name}</DialogTitle>
                        <DialogDescription>
                            People with access see the folder and its folder-only videos, and can upload into it.
                            {list && !list.canManage ? " Only the folder's creator or a folder admin can change this." : ""}
                        </DialogDescription>
                    </DialogHeader>
                    {!list ? (
                        <div className="flex justify-center py-6">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                    ) : (
                        <div className="space-y-5">
                            <PrivacyChoice
                                name={`folder-privacy-${folder.id}`}
                                value={visibility}
                                onChange={(next) => void changeVisibility(next)}
                                disabled={!list.canManage || busy}
                            />

                            {visibility === FolderVisibility.INVITATION && (
                                <div className="space-y-3">
                                    <h3 className="text-sm font-medium">Invited members</h3>
                                    <ul className="divide-y rounded-lg border">
                                        {list.members.map((member) => {
                                            const canRemoveMember = list.canManage && !member.isCreator && (list.isCreator || member.role !== FolderMemberRole.ADMIN)
                                            return (
                                                <li key={member.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium">{personLabel(member)}</p>
                                                        <p className="text-xs text-muted-foreground">
                                                            {member.isCreator ? "Creator" : formatFolderMemberRole(member.role)}
                                                        </p>
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-1.5">
                                                        {list.isCreator && !member.isCreator && (
                                                            <Select
                                                                value={member.role}
                                                                onValueChange={(next) => void changeMemberRole(member.id, next as FolderMemberRole)}
                                                                disabled={busy}
                                                            >
                                                                <SelectTrigger className="h-8 w-24 text-xs" aria-label={`Role for ${personLabel(member)}`}>
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value={FolderMemberRole.MEMBER}>Member</SelectItem>
                                                                    <SelectItem value={FolderMemberRole.ADMIN}>Admin</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        )}
                                                        {canRemoveMember && (
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                aria-label={`Remove ${personLabel(member)}`}
                                                                onClick={() => setConfirmRemove(member)}
                                                            >
                                                                <Trash2 className="h-4 w-4 text-destructive" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                    {list.canManage && (
                                        <div className="space-y-2">
                                            <div className="flex gap-2">
                                                <Select value={picked} onValueChange={setPicked} disabled={list.candidates.length === 0 || busy}>
                                                    <SelectTrigger aria-label="Workspace member to invite">
                                                        <SelectValue placeholder={list.candidates.length === 0 ? "Everyone in the workspace is invited" : "Choose a workspace member"} />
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
                                                    aria-label="Username to invite"
                                                    placeholder="Or enter @username"
                                                    value={usernameInput}
                                                    onChange={(e) => setUsernameInput(e.target.value)}
                                                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void add(usernameInput))}
                                                    disabled={busy}
                                                />
                                                <Button type="button" variant="outline" onClick={() => void add(usernameInput)} disabled={!usernameInput.trim() || busy}>
                                                    Invite
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                            {visibility === FolderVisibility.WORKSPACE && (list.isCreator || list.members.some((m) => !m.isCreator && m.role === FolderMemberRole.ADMIN)) && (
                                <div className="space-y-3">
                                    <h3 className="text-sm font-medium">Folder admins</h3>
                                    <ul className="divide-y rounded-lg border">
                                        {list.members
                                            .filter((member) => member.isCreator || member.role === FolderMemberRole.ADMIN)
                                            .map((member) => (
                                                <li key={member.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium">{personLabel(member)}</p>
                                                        <p className="text-xs text-muted-foreground">
                                                            {member.isCreator ? "Creator" : "Admin"}
                                                        </p>
                                                    </div>
                                                    {list.isCreator && !member.isCreator && (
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
                                    {list.isCreator && (
                                        <div className="space-y-2">
                                            <div className="flex gap-2">
                                                <Select value={picked} onValueChange={setPicked} disabled={list.candidates.length === 0 || busy}>
                                                    <SelectTrigger aria-label="Workspace member to make folder admin">
                                                        <SelectValue placeholder={list.candidates.length === 0 ? "No other workspace members" : "Choose a workspace member"} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {list.candidates.map((person) => (
                                                            <SelectItem key={person.id} value={person.id}>{personLabel(person)}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Button type="button" onClick={() => void add(undefined, FolderMemberRole.ADMIN)} disabled={!picked || busy}>
                                                    Add admin
                                                </Button>
                                            </div>
                                            <div className="flex gap-2">
                                                <Input
                                                    aria-label="Username to make folder admin"
                                                    placeholder="Or enter @username"
                                                    value={usernameInput}
                                                    onChange={(e) => setUsernameInput(e.target.value)}
                                                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void add(usernameInput, FolderMemberRole.ADMIN))}
                                                    disabled={busy}
                                                />
                                                <Button type="button" variant="outline" onClick={() => void add(usernameInput, FolderMemberRole.ADMIN)} disabled={!usernameInput.trim() || busy}>
                                                    Add admin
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

/** Workspace folders management page for listing, creating, sharing, and deleting folders in the current workspace. */
export default function Folders() {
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
            toast.error("Could not load folders");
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
            toast.error("Could not create the folder");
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
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Folders</h1>
                    <p className="mt-2 max-w-[60ch] text-muted-foreground">
                        {workspaceName ? `Folders in ${workspaceName}. ` : ""}Each folder decides who in the workspace can open the videos inside it.
                    </p>
                </div>
                {canCreate && folders.length > 0 ? (
                    <Button type="button" onClick={() => setIsDialogOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden />
                        New folder
                    </Button>
                ) : null}
            </header>

            {isLoading ? (
                <ul aria-label="Loading folders" className="mt-8 divide-y border-y">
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
            ) : folders.length === 0 ? (
                canCreate ? (
                    <button
                        type="button"
                        onClick={() => setIsDialogOpen(true)}
                        className="mt-8 flex w-full flex-col items-start gap-4 rounded-2xl border-2 border-dashed px-6 py-12 text-left transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:px-10"
                    >
                        <span aria-hidden className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Plus size={20} />
                        </span>
                        <span>
                            <span className="block text-lg font-semibold">Create your first folder</span>
                            <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                                Group videos for a project or team, and choose whether the whole workspace, invited people, or only you can open them.
                            </span>
                        </span>
                    </button>
                ) : (
                    <div className="mt-8 rounded-2xl border px-6 py-12 sm:px-10">
                        <p className="text-lg font-semibold">No folders you can open yet</p>
                        <p className="mt-1 text-sm text-muted-foreground">Folders shared with you in this workspace show up here.</p>
                    </div>
                )
            ) : (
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
                                            <span>You&apos;re not in this folder</span>
                                        ) : (
                                            <>
                                                <span className="inline-flex items-center gap-1.5">
                                                    <PrivacyIcon size={13} aria-hidden />
                                                    {formatFolderVisibility(folder.visibility)}
                                                </span>
                                                <span>{count(folder.videoCount, "video")}</span>
                                                {folder.visibility === FolderVisibility.INVITATION ? (
                                                    <span>{count(folder.memberCount, "member")}</span>
                                                ) : null}
                                            </>
                                        )}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    {showAccess ? <FolderAccessDialog folder={folder} onChanged={() => void reload()} /> : null}
                                    {folder.canDelete ? (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={`Delete ${folder.name}`}
                                            onClick={() => setConfirmDelete(folder)}
                                        >
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    ) : null}
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}

            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>New folder</DialogTitle>
                        <DialogDescription>
                            Name the folder and choose who in this workspace can access it.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-5"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void submitFolder()
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor="folder-name">Name</Label>
                            <Input
                                id="folder-name"
                                value={newFolderName}
                                onChange={(e) => setNewFolderName(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <div className="space-y-2">
                            <p className="text-sm font-medium">Who can access it</p>
                            <PrivacyChoice
                                name="folder-create-privacy"
                                value={newFolderVisibility}
                                onChange={setNewFolderVisibility}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="submit" disabled={creating || !newFolderName.trim()}>
                                {creating ? "Creating…" : "Create folder"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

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
