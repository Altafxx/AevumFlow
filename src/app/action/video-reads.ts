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
import { normalizeTag } from "@/lib/video-tags";
import { visibleVideoWhere, VideoVisibility } from "@/lib/video-visibility";

/** Public videos from every workspace, optionally filtered by a `#tag` name. */
export async function fetchExploreVideos(tag?: string) {
    const actor = await getActor()
    if (!roleHasPermission(actor.role, Permission.VIDEO_READ)) return []

    const normalizedTag = tag ? normalizeTag(tag) : null
    if (tag && !normalizedTag) return []

    return await db.video.findMany({
        where: {
            visibility: VideoVisibility.PUBLIC,
            trashedAt: null,
            ...(normalizedTag ? { tags: { some: { tag: { name: normalizedTag } } } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
            workspace: { select: { id: true, name: true } },
            owner: { select: { id: true, name: true } },
            tags: { include: { tag: { select: { name: true } } }, orderBy: { tag: { name: 'asc' } } },
        },
    })
}

/** Watchable videos in the current workspace grouped by openable folders, plus locked folder entries for the workspace Owner. */
export async function fetchWorkspaceHome() {
    const actor = await getActor()
    if (!actor.id || !roleHasPermission(actor.role, Permission.VIDEO_READ)) return null
    const context = await getWorkspaceContext(actor)
    if (!context) return null
    const actorId = actor.id
    const workspaceId = context.current.id

    const viewer = await watchViewerFor(actor)
    const [videos, folders] = await Promise.all([
        db.video.findMany({
            where: { AND: [{ workspaceId }, visibleVideoWhere(viewer)] },
            orderBy: { createdAt: 'desc' },
        }),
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
    ])

    const openFolderIds = new Set(folders.filter((folder) => canAccessFolder(actorId, folder)).map((folder) => folder.id))
    const mappedFolders = folders.map((folder) => {
        const folderVideos = openFolderIds.has(folder.id) ? videos.filter((video) => video.folderID === folder.id) : []
        const latestActivity = folderVideos[0]?.createdAt.getTime() ?? folder.updatedAt.getTime()
        return {
            folder: {
                id: folder.id,
                publicId: folder.publicId,
                name: folder.name,
                locked: !openFolderIds.has(folder.id),
                videos: folderVideos,
            },
            latestActivity,
        }
    })
    mappedFolders.sort((left, right) => right.latestActivity - left.latestActivity)

    return {
        workspace: { id: workspaceId, name: context.current.name, role: context.current.role },
        canUpload: canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE),
        videos: videos.filter((video) => video.folderID == null || !openFolderIds.has(video.folderID)),
        folders: mappedFolders.map((entry) => entry.folder),
    }
}

/** A folder and its watchable videos, only for people with access to that folder (the workspace Owner cannot open a locked one). */
export async function fetchFolderPage(publicId: string) {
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
    const videos = await db.video.findMany({
        where: { AND: [{ folderID: folder.id }, visibleVideoWhere(viewer)] },
        orderBy: { createdAt: 'desc' },
    })

    return {
        folder: { id: folder.id, publicId: folder.publicId, name: folder.name },
        canUpload: canCreateInWorkspace(actor, role, Permission.VIDEO_CREATE),
        videos,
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
