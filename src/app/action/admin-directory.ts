"use server"
import { ROUTES } from "@/lib/routes"
import {
    ADMIN_DIRECTORY_PAGE_SIZE,
    type AdminDirectory,
    type AdminDirectoryCounts,
    type AdminDirectoryKind,
    type AdminFolder,
    type AdminUser,
    type AdminVideo,
} from "@/components/admin/v1/types"
import { db } from "@/lib/db-client"
import { type Role } from "@/lib/permission-map"
import { purgeExpiredTrashedVideos } from "@/lib/trash"
import { isUserBanned } from "@/lib/user-ban"
import { ownerLabel, requireStaff } from "@/lib/admin-guards"
import { FolderVisibility } from "@/lib/folder-visibility"
import { VideoVisibility } from "@/lib/video-visibility"
import { hasVideoSearch, parseVideoSearchQuery, videoSearchWhere } from "@/lib/video-search"

type VideoWhere = NonNullable<NonNullable<Parameters<typeof db.video.findMany>[0]>["where"]>
type UserWhere = NonNullable<NonNullable<Parameters<typeof db.user.findMany>[0]>["where"]>

const newestFirst = [{ createdAt: "desc" as const }, { id: "desc" as const }]
const byEmail = [{ email: "asc" as const }, { id: "asc" as const }]

/** Lists one page of videos matching `where`, newest first, with folder, owner, and tag names for the admin tables. */
async function listVideos(where: VideoWhere, skip: number, take: number): Promise<AdminVideo[]> {
    const videos = await db.video.findMany({
        where,
        orderBy: newestFirst,
        skip,
        take,
        include: {
            folder: { select: { name: true } },
            owner: { select: { name: true, email: true } },
            tags: {
                include: { tag: { select: { name: true } } },
                orderBy: { tag: { name: "asc" } },
            },
        },
    })
    return videos.map((video) => ({
        id: video.id,
        publicId: video.publicId,
        title: video.title,
        description: video.description,
        filename: video.filename,
        visibility: video.visibility,
        inFolder: video.folderID != null,
        isProcessing: video.isProcessing,
        isReady: video.isReady,
        trashedAt: video.trashedAt ? video.trashedAt.toISOString() : null,
        createdAt: video.createdAt.toISOString(),
        folderName: video.folder?.name ?? null,
        ownerName: ownerLabel(video.owner),
        tags: video.tags.map((entry) => entry.tag.name),
    }))
}

/** Lists one page of folders, newest first, with owner, workspace, video, and member counts. */
async function listFolders(skip: number, take: number): Promise<AdminFolder[]> {
    const folders = await db.folder.findMany({
        orderBy: newestFirst,
        skip,
        take,
        include: {
            owner: { select: { name: true, email: true } },
            workspace: { select: { name: true } },
            _count: { select: { Video: true, members: true } },
        },
    })
    return folders.map((folder) => ({
        id: folder.id,
        publicId: folder.publicId,
        name: folder.name,
        path: folder.path,
        visibility: folder.visibility,
        memberCount: folder._count.members,
        createdAt: folder.createdAt.toISOString(),
        videoCount: folder._count.Video,
        ownerName: ownerLabel(folder.owner),
        workspaceName: folder.workspace.name,
    }))
}

/** Lists one page of accounts sorted by email, with the ban state that is still in force. */
async function listUsers(where: UserWhere, skip = 0, take?: number): Promise<AdminUser[]> {
    const users = await db.user.findMany({
        where,
        orderBy: byEmail,
        skip,
        take,
        select: {
            id: true,
            name: true,
            firstName: true,
            middleName: true,
            lastName: true,
            username: true,
            dateOfBirth: true,
            email: true,
            emailVerified: true,
            bannedAt: true,
            banExpiresAt: true,
            banReason: true,
            role: true,
            _count: { select: { videos: true, folders: true } },
        },
    })
    return users.map((user) => {
        const activeBan = isUserBanned(user)
        return {
            id: user.id,
            name: user.name,
            firstName: user.firstName,
            middleName: user.middleName,
            lastName: user.lastName,
            username: user.username,
            dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
            email: user.email,
            videoCount: user._count.videos,
            folderCount: user._count.folders,
            emailVerified: user.emailVerified != null,
            bannedAt: activeBan && user.bannedAt ? user.bannedAt.toISOString() : null,
            banExpiresAt: activeBan && user.banExpiresAt ? user.banExpiresAt.toISOString() : null,
            banReason: activeBan ? user.banReason : null,
            role: user.role,
        }
    })
}

/** Every account with a ban on record; the set stays small, so it is loaded whole for the Banned tab. */
async function listBannedUsers(): Promise<AdminUser[]> {
    const users = await listUsers({ bannedAt: { not: null } })
    return users.filter((user) => Boolean(user.bannedAt))
}

/** Admin Videos tab filter: untrashed videos matching the search query (words also match the uploader). */
function activeVideosWhere(searchQuery: string): VideoWhere {
    const search = parseVideoSearchQuery(searchQuery)
    return { AND: [{ trashedAt: null }, videoSearchWhere(search, { includeOwner: true })] }
}

/** Totals for the admin summary strip, tab badges, and "Load more" counts, computed in the database rather than from loaded rows. */
async function directoryCounts(searchQuery: string): Promise<AdminDirectoryCounts> {
    const searching = hasVideoSearch(parseVideoSearchQuery(searchQuery))
    const [videos, videosMatching, publicVideos, notReady, trashed, folderGroups, users, unverifiedUsers, banned] = await Promise.all([
        db.video.count({ where: { trashedAt: null } }),
        searching ? db.video.count({ where: activeVideosWhere(searchQuery) }) : null,
        db.video.count({ where: { trashedAt: null, visibility: VideoVisibility.PUBLIC } }),
        db.video.count({ where: { trashedAt: null, isProcessing: false, isReady: false } }),
        db.video.count({ where: { trashedAt: { not: null } } }),
        db.folder.groupBy({ by: ["visibility"], _count: { _all: true } }),
        db.user.count(),
        db.user.count({ where: { emailVerified: null } }),
        db.user.count({ where: { bannedAt: { not: null } } }),
    ])
    const folderCount = (visibility: FolderVisibility) =>
        folderGroups.find((group) => group.visibility === visibility)?._count._all ?? 0
    const foldersWorkspace = folderCount(FolderVisibility.WORKSPACE)
    const foldersInvitation = folderCount(FolderVisibility.INVITATION)
    const foldersPrivate = folderCount(FolderVisibility.PRIVATE)
    return {
        videos,
        videosMatching: videosMatching ?? videos,
        publicVideos,
        notReady,
        trashed,
        folders: foldersWorkspace + foldersInvitation + foldersPrivate,
        foldersWorkspace,
        foldersInvitation,
        foldersPrivate,
        users,
        unverifiedUsers,
        banned,
    }
}

/**
 * Purges expired trash and returns the first page of each admin table, the banned accounts, and the totals for the staff-only
 * `/admin` directory. `searchQuery` (see `parseVideoSearch`) narrows the Videos table only.
 */
export async function fetchAdminDirectory(searchQuery = ""): Promise<{ directory: AdminDirectory; actorRole: Role }> {
    const actor = await requireStaff(ROUTES.admin)
    await purgeExpiredTrashedVideos()
    const size = ADMIN_DIRECTORY_PAGE_SIZE
    const [videos, trashed, folders, users, bannedUsers, counts] = await Promise.all([
        listVideos(activeVideosWhere(searchQuery), 0, size),
        listVideos({ trashedAt: { not: null } }, 0, size),
        listFolders(0, size),
        listUsers({}, 0, size),
        listBannedUsers(),
        directoryCounts(searchQuery),
    ])
    return { actorRole: actor.role, directory: { videos, trashed, folders, users, bannedUsers, counts } }
}

/** Loads the next page of one admin table, starting after `offset` rows, for staff who clicked "Load more". */
export async function fetchAdminDirectoryPage(
    kind: AdminDirectoryKind,
    offset: number,
    searchQuery = "",
): Promise<AdminVideo[] | AdminFolder[] | AdminUser[]> {
    await requireStaff(ROUTES.admin)
    const skip = Number.isSafeInteger(offset) && offset > 0 ? offset : 0
    const take = ADMIN_DIRECTORY_PAGE_SIZE
    if (kind === "videos") return listVideos(activeVideosWhere(searchQuery), skip, take)
    if (kind === "trash") return listVideos({ trashedAt: { not: null } }, skip, take)
    if (kind === "folders") return listFolders(skip, take)
    return listUsers({}, skip, take)
}
