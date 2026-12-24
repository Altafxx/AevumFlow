"use server"
import { db } from "@/lib/db-client"
import { getActor } from "@/lib/access";
import {
    canAccessFolder,
    canCreateInWorkspace,
    folderListWhere,
    getWorkspaceContext,
    isFolderMember,
    watchViewerFor,
    workspaceRoleFor,
} from "@/lib/workspace";
import { Permission, roleHasPermission } from "@/lib/permission-map";
import { parseVideoSearchQuery, videoSearchWhere } from "@/lib/video-search";
import { visibleVideoWhere, VideoVisibility } from "@/lib/video-visibility";
import { pageRange, splitPage } from "@/lib/pagination";

const FOLDER_PREVIEW_SIZE = 12
const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }]

/**
 * One page of public videos from every workspace, newest first, narrowed by a search query string
 * (`q`, `tag`, `from`, `to`, `tz`; see `parseVideoSearch`). The query is parsed here, never trusted as a filter.
 */
export async function fetchExploreVideos(searchQuery = "", page = 1) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, Permission.VIDEO_READ)) return { items: [], hasNext: false }

    const search = parseVideoSearchQuery(searchQuery)
    const rows = await db.video.findMany({
        where: {
            AND: [{ visibility: VideoVisibility.PUBLIC, trashedAt: null }, videoSearchWhere(search)],
        },
        orderBy: newestFirst,
        ...pageRange(page),
        // Only the fields the card and the public list show: no filenames, owner IDs, folder IDs, or storage sizes.
        select: {
            id: true,
            publicId: true,
            title: true,
            description: true,
            path: true,
            thumbnail: true,
            createdAt: true,
            isProcessing: true,
            isReady: true,
            workspace: { select: { id: true, name: true } },
            owner: { select: { id: true, name: true } },
            tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: 'asc' } } },
        },
    })
    return splitPage(rows)
}

/**
 * The current workspace's home: one page of watchable loose videos (not in an openable folder), the folders the viewer can open
 * with a short preview and total count each, and locked folder entries for the workspace Owner.
 */
export async function fetchWorkspaceHome(page = 1) {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null
    const context = await getWorkspaceContext(actor)
    if (!context) return null
    const actorId = actor.id
    const workspaceId = context.current.id

    const viewer = await watchViewerFor(actor)
    const visible = { AND: [{ workspaceId }, visibleVideoWhere(viewer)] }
    const [folders, folderCounts] = await Promise.all([
        db.folder.findMany({
            where: folderListWhere(workspaceId, actorId, context.current.role),
            orderBy: { updatedAt: 'desc' },
            select: {
                id: true,
                publicId: true,
                name: true,
                updatedAt: true,
                visibility: true,
                ownerId: true,
                members: { where: { userId: actorId }, select: { userId: true } },
            },
        }),
        db.video.groupBy({ by: ['folderID'], where: visible, _count: { _all: true } }),
    ])

    const openFolders = folders.filter((folder) => canAccessFolder(actorId, folder))
    const openFolderIds = openFolders.map((folder) => folder.id)
    const countByFolder = new Map(folderCounts.flatMap((row) => (row.folderID == null ? [] : [[row.folderID, row._count._all] as const])))
    const previews = await Promise.all(openFolders.map((folder) => db.video.findMany({
        where: { AND: [visible, { folderID: folder.id }] },
        orderBy: newestFirst,
        take: FOLDER_PREVIEW_SIZE,
    })))

    const looseWhere = {
        AND: [visible, { OR: [{ folderID: null }, { folderID: { notIn: openFolderIds } }] }],
    }
    const [looseRows, looseTotal] = await Promise.all([
        db.video.findMany({ where: looseWhere, orderBy: newestFirst, ...pageRange(page) }),
        db.video.count({ where: looseWhere }),
    ])
    const loose = splitPage(looseRows)

    const mappedFolders = openFolders.map((folder, index) => {
        const videos = previews[index]
        return {
            folder: {
                id: folder.id,
                publicId: folder.publicId,
                name: folder.name,
                locked: false,
                videoCount: countByFolder.get(folder.id) ?? 0,
                videos,
            },
            latestActivity: videos[0]?.createdAt.getTime() ?? folder.updatedAt.getTime(),
        }
    })
    const lockedFolders = folders
        .filter((folder) => !canAccessFolder(actorId, folder))
        .map((folder) => ({
            id: folder.id,
            publicId: folder.publicId,
            name: folder.name,
            locked: true,
            videoCount: 0,
            videos: [],
        }))
    mappedFolders.sort((left, right) => right.latestActivity - left.latestActivity)

    return {
        workspace: { id: workspaceId, name: context.current.name, role: context.current.role },
        canUpload: canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE),
        looseTotal,
        videos: loose.items,
        hasNext: loose.hasNext,
        folders: [...mappedFolders.map((entry) => entry.folder), ...lockedFolders],
    }
}

/**
 * One page of search results across every video in the current workspace the viewer can watch (in any folder they can
 * open), newest first, with the total match count. Home shows this flat list instead of folder sections while searching.
 */
export async function searchWorkspaceVideos(searchQuery: string, page = 1) {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null
    const context = await getWorkspaceContext(actor)
    if (!context) return null

    const viewer = await watchViewerFor(actor)
    const search = parseVideoSearchQuery(searchQuery)
    const where = { AND: [{ workspaceId: context.current.id }, visibleVideoWhere(viewer), videoSearchWhere(search)] }
    const [rows, total] = await Promise.all([
        db.video.findMany({ where, orderBy: newestFirst, ...pageRange(page) }),
        db.video.count({ where }),
    ])
    return {
        workspace: { id: context.current.id, name: context.current.name },
        total,
        ...splitPage(rows),
    }
}

/** One page of a folder's watchable videos, only for people with access to that folder (the workspace Owner cannot open a locked one). */
export async function fetchFolderPage(publicId: string, page = 1) {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null

    const folder = await db.folder.findUnique({
        where: { publicId },
        select: { id: true, publicId: true, name: true, workspaceId: true },
    })
    if (!folder || !(await isFolderMember(actor.id, folder.id))) return null

    const [viewer, role] = await Promise.all([
        watchViewerFor(actor),
        workspaceRoleFor(actor.id, folder.workspaceId),
    ])
    const rows = await db.video.findMany({
        where: { AND: [{ folderID: folder.id }, visibleVideoWhere(viewer)] },
        orderBy: newestFirst,
        ...pageRange(page),
    })
    const { items, hasNext } = splitPage(rows)

    return {
        folder: { id: folder.id, publicId: folder.publicId, name: folder.name },
        canUpload: canCreateInWorkspace(actor, role, Permission.VIDEO_CREATE),
        videos: items,
        hasNext,
    }
}

/** Polls processing state and thumbnail paths for up to 50 visible video IDs so the home view can refresh pending uploads. */
export async function fetchHomeVideoStatuses(ids: number[]) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, Permission.VIDEO_READ)) return []

    const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50)
    if (unique.length === 0) return []

    const viewer = await watchViewerFor(actor)
    const videos = await db.video.findMany({
        where: { AND: [{ id: { in: unique } }, visibleVideoWhere(viewer)] },
        select: { id: true, isProcessing: true, thumbnail: true },
    })

    return videos.map((video) => ({
        id: video.id,
        isProcessing: video.isProcessing,
        thumbnail: video.thumbnail,
    }))
}
