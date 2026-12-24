"use client"
import { useCallback, useState } from "react"
import { Loader2, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    addFolderMember,
    fetchFolderMembers,
    removeFolderMember,
    setFolderMemberRole,
    updateFolderVisibility,
} from "@/app/action/folder"
import { FolderMemberRole } from "@/lib/folder-roles"
import { FolderVisibility } from "@/lib/folder-visibility"
import { useI18n } from "@/components/i18n-provider"
import type { FolderMember, FolderRow, MemberList } from "@/components/folders/folder-people"
import { PrivacyChoice } from "@/components/folders/folder-privacy-choice"
import { FolderAdmins, FolderInvitedMembers, FolderRemoveMemberDialog } from "@/components/folders/folder-members-list"

/** Access button and dialog for a folder: privacy setting, invited members, folder admins, and member removal. */
export function FolderAccessDialog({ folder, onChanged }: { folder: FolderRow; onChanged: () => void }) {
    const { t } = useI18n()
    const [open, setOpen] = useState(false)
    const [visibility, setVisibility] = useState<FolderVisibility>(folder.visibility)
    const [list, setList] = useState<MemberList | null>(null)
    const [picked, setPicked] = useState("")
    const [usernameInput, setUsernameInput] = useState("")
    const [busy, setBusy] = useState(false)
    const [confirmRemove, setConfirmRemove] = useState<FolderMember | null>(null)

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
            toast.success(t("media.folders.privacySet", { privacy: t(`folderVisibility.${result.visibility}.label`) }))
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
            toast.success(role === FolderMemberRole.ADMIN ? t("media.folders.adminAdded") : t("media.folders.memberInvited"))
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
            toast.success(t("media.folders.roleSet", { role: t(`media.folders.role.${result.role}`) }))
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
            toast.success(t("media.folders.memberRemoved"))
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
                aria-label={t("media.folders.accessLabel", { folder: folder.name })}
                onClick={() => changeOpen(true)}
            >
                <Users className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">{t("media.folders.access")}</span>
            </Button>
            <Dialog open={open} onOpenChange={changeOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("media.folders.accessTitle", { folder: folder.name })}</DialogTitle>
                        <DialogDescription>
                            {t("media.folders.accessDescription")}
                            {list && !list.canManage ? ` ${t("media.folders.accessReadOnly")}` : ""}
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
                                <FolderInvitedMembers
                                    list={list}
                                    busy={busy}
                                    picked={picked}
                                    onPickedChange={setPicked}
                                    usernameInput={usernameInput}
                                    onUsernameInputChange={setUsernameInput}
                                    onAdd={add}
                                    onRequestRemove={setConfirmRemove}
                                    onChangeRole={(userId, role) => void changeMemberRole(userId, role)}
                                />
                            )}
                            {visibility === FolderVisibility.WORKSPACE && (list.isCreator || list.members.some((m) => !m.isCreator && m.role === FolderMemberRole.ADMIN)) && (
                                <FolderAdmins
                                    list={list}
                                    busy={busy}
                                    picked={picked}
                                    onPickedChange={setPicked}
                                    usernameInput={usernameInput}
                                    onUsernameInputChange={setUsernameInput}
                                    onAdd={add}
                                    onRequestRemove={setConfirmRemove}
                                />
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
            <FolderRemoveMemberDialog
                folderName={folder.name}
                member={confirmRemove}
                busy={busy}
                onCancel={() => setConfirmRemove(null)}
                onConfirm={() => void remove()}
            />
        </>
    )
}
