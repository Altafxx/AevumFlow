"use server"
import { ROUTES } from "@/lib/routes"

import { createHash, randomBytes } from "crypto"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:workspace")
import { getActor } from "@/lib/access"
import { normalizeEmail } from "@/lib/email-verification"
import { appBaseUrl, renderEmail } from "@/lib/email-template"
import { mailDeliveryAvailable, sendMail } from "@/lib/smtp"
import {
    canCreateInWorkspace,
    clearCurrentWorkspaceCookie,
    deleteWorkspaceAndContent,
    folderListWhere,
    getWorkspaceContext,
    leaveWorkspaceRows,
    setCurrentWorkspaceCookie,
    watchViewerFor,
    workspaceRoleFor,
} from "@/lib/workspace"
import {
    assignableWorkspaceRoles,
    canChangeWorkspaceRole,
    canRemoveWorkspaceMember,
    formatWorkspaceRole,
    isWorkspaceRole,
    workspaceRoleHas,
    WorkspaceRole,
} from "@/lib/workspace-roles"
import { Permission } from "@/lib/permission-map"
import { isPrismaError } from "@/lib/prisma-errors"
import { listApiKeysForWorkspace } from "@/lib/api-key"
import { FolderVisibility } from "@/lib/folder-visibility"
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path"
import { relativeTimeLabel } from "@/lib/relative-time"
import { videoThumbnailUrl } from "@/lib/thumbnail-storage"
import { visibleVideoWhere } from "@/lib/video-visibility"

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const NAME_MAX = 80

function failure(error: string) {
    return { error }
}

function hashToken(raw: string) {
    return createHash("sha256").update(raw).digest("hex")
}

function isRawToken(raw: string) {
    return /^[a-f0-9]{64}$/.test(raw)
}

function inviteLink(rawToken: string) {
    return `${appBaseUrl()}${ROUTES.invite(rawToken)}`
}

function revalidateWorkspacePages() {
    revalidatePath("/", "layout")
}

async function currentWithRole() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!actor.id || !context) return null
    return { actor: { ...actor, id: actor.id }, context, workspace: context.current }
}

/** Returns the signed-in user's active workspace, membership list, and upload/folder creation flags for the navigation bar. */
export async function fetchWorkspaceNav() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context) return null
    return {
        current: context.current,
        workspaces: context.workspaces,
        canUpload: canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE),
        canCreateFolder: canCreateInWorkspace(actor, context.current.role, Permission.FOLDER_CREATE),
    }
}

/** Switches the signed-in user's active workspace cookie after verifying membership and revalidates the root layout. */
export async function switchWorkspace(workspaceId: string) {
    const actor = await getActor()
    if (!actor.id) return failure("Sign in first")
    const role = await workspaceRoleFor(actor.id, workspaceId)
    if (!role) return failure("You are not a member of that workspace")
    await setCurrentWorkspaceCookie(workspaceId)
    log.info("Workspace switched", { event: "workspace.switched", userId: actor.id, workspaceId })
    revalidateWorkspacePages()
    return { ok: true as const }
}

/** Loads members, active invites, workspace API keys, and role-based capability flags for the current workspace settings page. */
export async function fetchWorkspaceSettings() {
    const current = await currentWithRole()
    if (!current) return null
    const { actor, workspace } = current
    const role = workspace.role

    const canManageApiKeys = role === WorkspaceRole.OWNER || role === WorkspaceRole.ADMIN
    const viewer = await watchViewerFor(actor)

    const [members, invites, apiKeys, videos, folders] = await Promise.all([
        db.workspaceMember.findMany({
            where: { workspaceId: workspace.id },
            orderBy: { createdAt: "asc" },
            select: { role: true, createdAt: true, user: { select: { id: true, name: true, username: true, email: true, image: true } } },
        }),
        workspaceRoleHas(role, "INVITE_MANAGE")
            ? db.workspaceInvite.findMany({
                where: { workspaceId: workspace.id, revokedAt: null, acceptedAt: null, expiresAt: { gt: new Date() } },
                orderBy: { createdAt: "desc" },
                select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
            })
            : Promise.resolve([]),
        canManageApiKeys ? listApiKeysForWorkspace(workspace.id) : Promise.resolve([]),
        db.video.findMany({
            where: { AND: [{ workspaceId: workspace.id }, visibleVideoWhere(viewer)] },
            orderBy: { createdAt: "desc" },
            include: {
                folder: { select: { name: true } },
                owner: { select: { name: true, email: true } },
                tags: {
                    include: { tag: { select: { name: true } } },
                    orderBy: { tag: { name: "asc" } },
                },
            },
        }),
        db.folder.findMany({
            where: folderListWhere(workspace.id, actor.id, role),
            orderBy: { updatedAt: "desc" },
            include: {
                _count: { select: { Video: true, members: true } },
                members: { where: { userId: actor.id }, select: { userId: true } },
            },
        }),
    ])

    return {
        workspace: { id: workspace.id, name: workspace.name, role, isOwner: workspace.ownerId === actor.id },
        canRename: workspaceRoleHas(role, "WORKSPACE_RENAME"),
        canInvite: workspaceRoleHas(role, "INVITE_MANAGE"),
        canManageApiKeys,
        apiKeys,
        canDelete: workspaceRoleHas(role, "WORKSPACE_DELETE") && workspace.ownerId === actor.id,
        assignableRoles: assignableWorkspaceRoles(role),
        emailAvailable: workspaceRoleHas(role, "INVITE_MANAGE") ? await mailDeliveryAvailable() : false,
        members: members.map((member) => ({
            userId: member.user.id,
            name: member.user.name,
            username: member.user.username,
            email: member.user.email,
            image: member.user.image,
            role: member.role,
            joinedAt: member.createdAt.toISOString(),
            isYou: member.user.id === actor.id,
            canChangeRole: member.user.id !== actor.id && member.role !== WorkspaceRole.OWNER
                && assignableWorkspaceRoles(role).some((next) => canChangeWorkspaceRole(role, member.role, next)),
            canRemove: member.user.id !== actor.id && canRemoveWorkspaceMember(role, member.role),
        })),
        invites: invites.map((invite) => ({
            id: invite.id,
            email: invite.email,
            role: invite.role,
            expiresAt: invite.expiresAt.toISOString(),
            createdAt: invite.createdAt.toISOString(),
        })),
        videos: videos.map((video) => ({
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            visibility: video.visibility,
            isProcessing: video.isProcessing,
            isReady: video.isReady,
            folderId: video.folderID,
            folderName: video.folder?.name ?? null,
            ownerName: video.owner?.name || video.owner?.email || null,
            tags: video.tags.map((entry) => entry.tag.name),
            thumbnailSrc: videoThumbnailUrl(video) ?? placeholderThumbnailUrl,
            createdAt: video.createdAt.toISOString(),
            createdLabel: relativeTimeLabel(video.createdAt),
        })),
        folders: folders.map((folder) => ({
            id: folder.id,
            publicId: folder.publicId,
            name: folder.name,
            visibility: folder.visibility,
            videoCount: folder._count.Video,
            memberCount: folder._count.members,
            locked: folder.members.length === 0 && folder.visibility !== FolderVisibility.WORKSPACE,
            createdAt: folder.createdAt.toISOString(),
        })),
    }
}

/** Renames the current workspace (Owner or Admin only) and revalidates the root layout. */
export async function renameWorkspace(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return failure("Enter a workspace name")
    if (trimmed.length > NAME_MAX) return failure(`Use ${NAME_MAX} characters or fewer`)

    const current = await currentWithRole()
    if (!current || !workspaceRoleHas(current.workspace.role, "WORKSPACE_RENAME")) {
        return failure("You cannot rename this workspace")
    }
    try {
        await db.workspace.update({ where: { id: current.workspace.id }, data: { name: trimmed } })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure("Workspace not found")
        throw error
    }
    log.info("Workspace renamed", { event: "workspace.renamed", userId: current.actor.id, workspaceId: current.workspace.id })
    revalidateWorkspacePages()
    return { ok: true as const, message: "Workspace renamed" }
}

/** Changes another member's workspace role within the actor's ceiling (below the actor's role, up to the actor's own role) and revalidates workspace settings. */
export async function changeWorkspaceMemberRole(userId: string, nextRole: string) {
    if (!isWorkspaceRole(nextRole)) return failure("Choose a valid role")
    const current = await currentWithRole()
    if (!current) return failure("Sign in first")
    if (userId === current.actor.id) return failure("You cannot change your own role")

    const workspaceId = current.workspace.id
    const target = await workspaceRoleFor(userId, workspaceId)
    const actorRole = await workspaceRoleFor(current.actor.id, workspaceId)
    if (!target || !actorRole) return failure("That member was not found")
    if (!canChangeWorkspaceRole(actorRole, target, nextRole)) {
        return failure("You can only change members below your role, up to your own role")
    }

    try {
        await db.workspaceMember.update({
            where: { workspaceId_userId: { workspaceId, userId } },
            data: { role: nextRole },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure("That member was not found")
        throw error
    }
    log.info("Workspace member role updated", { event: "workspace.member_role_changed", actorId: current.actor.id, workspaceId: current.workspace.id, targetUserId: userId, role: nextRole })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: "Role updated" }
}

/** Removes a lower-ranked member from the current workspace along with their folder memberships in it, then revalidates workspace settings. */
export async function removeWorkspaceMember(userId: string) {
    const current = await currentWithRole()
    if (!current) return failure("Sign in first")
    if (userId === current.actor.id) return failure("Use Leave workspace to remove yourself")

    const workspaceId = current.workspace.id
    const target = await workspaceRoleFor(userId, workspaceId)
    const actorRole = await workspaceRoleFor(current.actor.id, workspaceId)
    if (!target || !actorRole) return failure("That member was not found")
    if (!canRemoveWorkspaceMember(actorRole, target)) {
        return failure("You can only remove members below your role")
    }

    await leaveWorkspaceRows(workspaceId, userId)
    log.info("Workspace member removed", { event: "workspace.member_removed", actorId: current.actor.id, workspaceId, targetUserId: userId })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: "Member removed" }
}

/** Removes the signed-in non-owner from the current workspace and its folders, clears the workspace cookie, and revalidates the root layout. */
export async function leaveWorkspace() {
    const current = await currentWithRole()
    if (!current) return failure("Sign in first")
    if (current.workspace.ownerId === current.actor.id) {
        return failure("The owner cannot leave. Delete the workspace instead.")
    }

    await leaveWorkspaceRows(current.workspace.id, current.actor.id)
    await clearCurrentWorkspaceCookie()
    log.info("Workspace left", { event: "workspace.left", userId: current.actor.id, workspaceId: current.workspace.id })
    revalidateWorkspacePages()
    return { ok: true as const, message: `You left ${current.workspace.name}` }
}

/** Permanently deletes the current workspace and all of its folders, videos, and files; restricted to the workspace Owner after exact name confirmation. */
export async function deleteWorkspace(confirmName: string) {
    const current = await currentWithRole()
    if (!current) return failure("Sign in first")
    const { actor, workspace } = current
    if (workspace.ownerId !== actor.id || !workspaceRoleHas(workspace.role, "WORKSPACE_DELETE")) {
        return failure("Only the workspace owner can delete it")
    }
    if (confirmName.trim() !== workspace.name) {
        return failure("Type the workspace name exactly to confirm")
    }

    const deleted = await deleteWorkspaceAndContent(workspace.id)
    if ("error" in deleted) return failure(deleted.error)

    await clearCurrentWorkspaceCookie()
    log.info("Workspace deleted", { event: "workspace.deleted", userId: current.actor.id, workspaceId: current.workspace.id })
    revalidateWorkspacePages()
    return { ok: true as const, message: `${workspace.name} was deleted` }
}

/** Creates a 7-day hashed workspace invite (reusable link or single-use email/username invite) for an assignable role, emailing the link when SMTP is available. */
export async function createWorkspaceInvite(input: { role: string; email?: string }) {
    if (!isWorkspaceRole(input.role)) return failure("Choose a valid role")
    const role: WorkspaceRole = input.role

    const current = await currentWithRole()
    if (!current) return failure("Sign in first")
    const { actor, workspace } = current
    if (!assignableWorkspaceRoles(workspace.role).includes(role)) {
        return failure("You cannot invite people with that role")
    }

    const rawTarget = input.email?.trim() ?? ""
    let email: string | null = null
    if (rawTarget) {
        if (rawTarget.startsWith("@") || !rawTarget.includes("@")) {
            const handle = rawTarget.replace(/^@/, "").toLowerCase()
            const target = await db.user.findUnique({ where: { username: handle }, select: { email: true } })
            if (!target?.email) return failure(`No account found with username @${handle}`)
            email = normalizeEmail(target.email)
        } else {
            email = normalizeEmail(rawTarget)
        }
    }
    if (rawTarget && !email) return failure("Enter a valid email")

    if (email) {
        const existing = await db.workspaceMember.findFirst({
            where: { workspaceId: workspace.id, user: { email } },
            select: { userId: true },
        })
        if (existing) return failure("That person is already a member")
    }

    const rawToken = randomBytes(32).toString("hex")
    const invite = await db.workspaceInvite.create({
        data: {
            workspaceId: workspace.id,
            tokenHash: hashToken(rawToken),
            email,
            role,
            invitedById: actor.id,
            expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
        select: { id: true },
    })

    const link = inviteLink(rawToken)
    let emailed = false
    if (email && await mailDeliveryAvailable()) {
        try {
            const inviter = await db.user.findUnique({ where: { id: actor.id }, select: { name: true, username: true } })
            const inviterName = inviter?.name?.trim() || (inviter?.username ? `@${inviter.username}` : "Someone")
            await sendMail({
                to: email,
                subject: `You're invited to ${workspace.name} on AevumFlow`,
                ...renderEmail({
                    preheader: `${inviterName} invited you to join ${workspace.name} as ${formatWorkspaceRole(role)}.`,
                    heading: `Join ${workspace.name} on AevumFlow`,
                    paragraphs: [
                        [inviterName, " invited you to join ", { strong: workspace.name }, " as ", { strong: formatWorkspaceRole(role) }, "."],
                        ["A workspace holds shared videos and folders. Accept the invite to see what's been shared with you."],
                    ],
                    action: { label: "Accept invite", url: link },
                    expires: "Expires in 7 days",
                    note: "This invite only works for this email address. If you weren't expecting it, ignore this email.",
                    reason: "You're getting this because a workspace admin on AevumFlow invited this address.",
                }),
            })
            emailed = true
        } catch (error) {
            log.error("Workspace invite email failed", { err: error })
        }
    }

    log.info("Workspace invite created", { event: "workspace.invite_created", actorId: current.actor.id, workspaceId: current.workspace.id, inviteId: invite.id, role: input.role, emailed })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, id: invite.id, link, emailed }
}

/** Revokes an active invite in the current workspace (Owner or Admin only) and revalidates workspace settings. */
export async function revokeWorkspaceInvite(inviteId: string) {
    const current = await currentWithRole()
    if (!current || !workspaceRoleHas(current.workspace.role, "INVITE_MANAGE")) {
        return failure("You cannot manage invites here")
    }
    const revoked = await db.workspaceInvite.updateMany({
        where: { id: inviteId, workspaceId: current.workspace.id, revokedAt: null },
        data: { revokedAt: new Date() },
    })
    if (revoked.count === 0) return failure("That invite was not found")
    log.info("Workspace invite revoked", { event: "workspace.invite_revoked", actorId: current.actor.id, workspaceId: current.workspace.id, inviteId })
    revalidatePath(ROUTES.workspace)
    return { ok: true as const, message: "Invite revoked" }
}

/** Validates a raw 64-hex invite token against its stored hash, returning the invite, `"expired"`, or `null` if missing, revoked, or already consumed. */
async function findUsableInvite(rawToken: string) {
    if (!isRawToken(rawToken)) return null
    const invite = await db.workspaceInvite.findUnique({
        where: { tokenHash: hashToken(rawToken) },
        select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            workspace: { select: { id: true, name: true } },
        },
    })
    if (!invite || invite.revokedAt || (invite.email && invite.acceptedAt)) return null
    if (invite.expiresAt.getTime() < Date.now()) return "expired" as const
    return invite
}

/** Previews a workspace invite token's status, target workspace, role, email-binding, and whether the current user is already a member. */
export async function previewWorkspaceInvite(rawToken: string) {
    const invite = await findUsableInvite(rawToken)
    if (!invite) return { status: "invalid" as const }
    if (invite === "expired") return { status: "expired" as const }

    const actor = await getActor()
    const alreadyMember = actor.id ? Boolean(await workspaceRoleFor(actor.id, invite.workspace.id)) : false
    return {
        status: "valid" as const,
        workspaceName: invite.workspace.name,
        role: invite.role,
        emailBound: Boolean(invite.email),
        alreadyMember,
    }
}

/** Accepts a valid workspace invite for the signed-in user (enforcing email match and single-use for email invites), switches the active workspace cookie, and revalidates the root layout. */
export async function acceptWorkspaceInvite(rawToken: string) {
    const actor = await getActor()
    if (!actor.id) return failure("Sign in to accept this invite")
    const actorId = actor.id

    const invite = await findUsableInvite(rawToken)
    if (!invite) return failure("This invite is invalid or has already been used")
    if (invite === "expired") return failure("This invite has expired. Ask for a new one.")

    if (invite.email) {
        const user = await db.user.findUnique({ where: { id: actorId }, select: { email: true } })
        if (normalizeEmail(user?.email ?? "") !== invite.email) {
            return failure("This invite was sent to a different email address")
        }
    }

    try {
        await db.$transaction(async (tx) => {
            const existing = await tx.workspaceMember.findUnique({
                where: { workspaceId_userId: { workspaceId: invite.workspace.id, userId: actorId } },
                select: { role: true },
            })
            if (!existing) {
                await tx.workspaceMember.create({
                    data: { workspaceId: invite.workspace.id, userId: actorId, role: invite.role },
                })
            }
            if (invite.email) {
                const claimed = await tx.workspaceInvite.updateMany({
                    where: { id: invite.id, acceptedAt: null },
                    data: { acceptedAt: new Date() },
                })
                if (claimed.count === 0) throw new Error("invite already used")
            }
        })
    } catch (error) {
        log.error("Could not accept invite", { err: error })
        return failure("This invite is invalid or has already been used")
    }

    await setCurrentWorkspaceCookie(invite.workspace.id)
    log.info("Workspace invite accepted", { event: "workspace.invite_accepted", userId: actor.id, workspaceId: invite.workspace.id, role: invite.role })
    revalidateWorkspacePages()
    return { ok: true as const, workspaceName: invite.workspace.name }
}
