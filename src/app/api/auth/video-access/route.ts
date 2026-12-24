import { NextRequest, NextResponse } from "next/server"
import { getToken } from "next-auth/jwt"
import { db } from "@/lib/db-client"
import { activePlaybackKey, viewerForApiKey } from "@/lib/api-key"
import { requestOriginMatches } from "@/lib/schemas/api-key"
import { createPlaybackToken, verifyPlaybackToken, videoFileKey } from "@/lib/playback-token"
import { isMasterPlaylist, playbackViewerKey, recordPlayback } from "@/lib/playback-stats"
import { getSiteSettings } from "@/lib/site-settings"
import { viewerIp } from "@/lib/viewer-ip"
import { canWatchVideo, watchRole } from "@/lib/watch-access"
import { activeSessionViewer } from "@/lib/session-viewer"
import { isUserBanned } from "@/lib/user-ban"
import { canAccessFolder } from "@/lib/workspace"
import { VideoVisibility } from "@/lib/video-visibility"
import { FolderVisibility } from "@/generated/prisma/client"
import { createLogger } from "@/lib/logger"

const log = createLogger("video-access")

type Viewer = {
    userId: string | null
    role: string | null
}

type ResolvedViewer =
    | { error: NextResponse }
    | { via: "api-key"; viewer: Viewer; apiKeyId: string }
    | { via: "workspace-api-key"; workspaceId: string; apiKeyId: string }
    | { via: "session"; viewer: Viewer }
    | { via: "playback"; viewer: Viewer; workspaceId: string | null; fileKey: string }

/** Extracts an API key or playback token from the `x-api-key` header, Bearer token, `x-original-uri`, or `key` query param. */
function readApiKey(request: NextRequest) {
    const header = request.headers.get("x-api-key")?.trim()
    if (header) return header

    const authorization = request.headers.get("authorization")
    if (authorization?.toLowerCase().startsWith("bearer ")) {
        const bearer = authorization.slice(7).trim()
        if (bearer) return bearer
    }

    const originalUri = request.headers.get("x-original-uri")
    if (originalUri) {
        try {
            const key = new URL(originalUri, "http://localhost").searchParams.get("key")?.trim()
            if (key) return key
        } catch {
            return null
        }
    }

    return request.nextUrl.searchParams.get("key")?.trim() || null
}

/** Reports whether a user account exists and is not banned at this moment. */
async function isViewerActive(userId: string) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { bannedAt: true, banExpiresAt: true } })
    return Boolean(user) && !isUserBanned(user)
}

/** Resolves the caller from an API key, playback token, or NextAuth session, enforcing API key origin restrictions. */
async function resolveViewer(request: NextRequest): Promise<ResolvedViewer> {
    const apiKey = readApiKey(request)
    if (apiKey) {
        if (apiKey.startsWith("afp.")) {
            // A playback token lives for 4 hours, so the key that minted it is checked again on every request:
            // revoking or expiring the key, banning its owner, or sending another origin stops playback at once.
            const playback = verifyPlaybackToken(apiKey)
            if (!playback) {
                return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
            }
            if (playback.apiKeyId) {
                const key = await activePlaybackKey(playback.apiKeyId)
                if (!key || key.workspaceId !== playback.workspaceId) {
                    return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
                }
                if (!requestOriginMatches(key.allowedOrigin, request.headers.get("origin"), request.headers.get("referer"))) {
                    log.warn("Playback token origin rejected", { event: "playback.origin_rejected", apiKeyId: playback.apiKeyId })
                    return { error: NextResponse.json({ error: "Origin not allowed" }, { status: 403 }) }
                }
                return {
                    via: "playback",
                    fileKey: playback.fileKey,
                    workspaceId: key.workspaceId,
                    viewer: { userId: key.userId, role: null },
                }
            }
            // A watch-page token only opens a Public video, so the signed-in viewer's ban is the only thing to re-check.
            if (playback.userId && !(await isViewerActive(playback.userId))) {
                return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
            }
            return {
                via: "playback",
                fileKey: playback.fileKey,
                workspaceId: null,
                viewer: { userId: playback.userId, role: null },
            }
        }

        const viewer = await viewerForApiKey(apiKey)
        if (!viewer) {
            return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
        }
        if (!requestOriginMatches(viewer.allowedOrigin, request.headers.get("origin"), request.headers.get("referer"))) {
            log.warn("API key origin rejected", { event: "playback.origin_rejected", apiKeyId: viewer.apiKeyId })
            return { error: NextResponse.json({ error: "Origin not allowed" }, { status: 403 }) }
        }
        if (viewer.kind === "workspace") {
            return { via: "workspace-api-key", apiKeyId: viewer.apiKeyId, workspaceId: viewer.workspaceId }
        }
        return { via: "api-key", apiKeyId: viewer.apiKeyId, viewer: { userId: viewer.userId, role: viewer.role } }
    }

    const session = await activeSessionViewer(await getToken({ req: request }))
    return { via: "session", viewer: { userId: session?.userId ?? null, role: session?.role ?? null } }
}

function granted(playbackToken?: string) {
    const response = NextResponse.json({ access: "granted" }, { status: 200 })
    if (playbackToken) response.headers.set("X-Playback-Token", playbackToken)
    return response
}

/** Grants playback, recording one view per `master.m3u8` GET and minting a scoped playback token for API key `.m3u8` requests. */
async function allow(
    request: NextRequest,
    originalUri: string,
    video: { id: number; path: string },
    resolved: Exclude<ResolvedViewer, { error: NextResponse }>,
) {
    const method = (request.headers.get("x-original-method") || request.method).toUpperCase()
    const apiKeyId = resolved.via === "api-key" || resolved.via === "workspace-api-key" ? resolved.apiKeyId : null
    const userId = resolved.via === "workspace-api-key" ? null : resolved.viewer.userId
    if (method === "GET" && isMasterPlaylist(originalUri)) {
        const ip = viewerIp(request.headers)
        log.info("Playback granted", {
            event: "playback.granted",
            videoId: video.id,
            via: resolved.via,
            ...(userId ? { userId } : {}),
            ...(apiKeyId ? { apiKeyId } : {}),
            ...(resolved.via === "workspace-api-key" ? { workspaceId: resolved.workspaceId } : {}),
        })
        try {
            await recordPlayback({
                videoId: video.id,
                viewerKey: playbackViewerKey({
                    apiKeyId,
                    userId,
                    ip,
                }),
                apiKeyId,
            })
        } catch (error) {
            log.error("Could not record playback", { videoId: video.id, err: error })
        }
    }
    const playbackToken =
        originalUri.toLowerCase().endsWith(".m3u8")
            ? resolved.via === "api-key" && resolved.viewer.userId
                ? createPlaybackToken(resolved.viewer.userId, video.path, null, resolved.apiKeyId)
                : resolved.via === "workspace-api-key"
                    ? createPlaybackToken(null, video.path, resolved.workspaceId, resolved.apiKeyId)
                    : undefined
            : undefined
    return granted(playbackToken)
}

function denied(viewer: Viewer) {
    if (!viewer.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }
    return NextResponse.json({ error: "Access denied" }, { status: 403 })
}

// nginx auth_request passes 401 and 403 through and turns any other status into a 500.
function invalidPath() {
    return NextResponse.json({ error: "Invalid video path" }, { status: 403 })
}

/** The path nginx serves. `X-Original-Path` is nginx's normalized `$uri`; the raw request URI is the fallback. */
function requestedPath(request: NextRequest) {
    const rawUri = request.headers.get("x-original-uri") || request.nextUrl.pathname
    const normalized = request.headers.get("x-original-path")
    let rawPath = rawUri.split("?")[0] ?? ""
    try {
        rawPath = decodeURIComponent(rawPath)
    } catch {
        return null
    }
    // nginx resolves dot segments before serving a file, so the checked video must come from the same path.
    if (hasDotSegment(rawPath) || (normalized != null && hasDotSegment(normalized))) return null
    return normalized || rawPath
}

function hasDotSegment(path: string) {
    return path.split(/[/\\]/).some((segment) => segment === "." || segment === "..")
}

/** Checks whether a workspace API key can watch a video (non-trashed Public, Workspace, or Workspace-wide Folder videos in that workspace). */
function canWorkspaceKeyWatchVideo(
    workspaceId: string,
    video: {
        workspaceId: string
        visibility: VideoVisibility
        trashedAt: Date | null
        folder: { visibility: FolderVisibility } | null
    },
) {
    if (video.trashedAt) return false
    if (video.workspaceId !== workspaceId) return false
    if (video.visibility === VideoVisibility.PUBLIC) return true
    if (video.visibility === VideoVisibility.WORKSPACE) return true
    if (video.visibility === VideoVisibility.FOLDER && video.folder?.visibility === FolderVisibility.WORKSPACE) {
        return true
    }
    return false
}

/** nginx `auth_request` handler that authorizes HLS video playback via session, API key, workspace API key, or playback token. */
export async function GET(request: NextRequest) {
    try {
        const path = requestedPath(request)
        if (!path) return invalidPath()
        const fileKey = path.match(/^\/video\/([^?#]+?)\.json(?:\/|$)/)?.[1]
        if (!fileKey || fileKey.includes("//")) return invalidPath()

        const resolved = await resolveViewer(request)
        if ("error" in resolved) return resolved.error

        const video = await db.video.findFirst({
            where: {
                path: `/video/${fileKey}.json/master.m3u8`,
            },
            select: {
                id: true,
                path: true,
                visibility: true,
                ownerId: true,
                allowedUsers: { select: { userId: true } },
                workspaceId: true,
                folderID: true,
                trashedAt: true,
                folder: { select: { visibility: true } },
            },
        })

        if (!video) {
            return NextResponse.json({ error: "Video not found" }, { status: 404 })
        }

        // A playback token is minted for one video and opens nothing else.
        if (resolved.via === "playback" && resolved.fileKey !== videoFileKey(video.path)) {
            return NextResponse.json({ error: "Access denied" }, { status: 403 })
        }

        if (resolved.via === "workspace-api-key" || (resolved.via === "playback" && resolved.workspaceId)) {
            const keyWorkspaceId = resolved.via === "workspace-api-key" ? resolved.workspaceId : resolved.workspaceId!
            if (!canWorkspaceKeyWatchVideo(keyWorkspaceId, video)) {
                return NextResponse.json({ error: "Access denied" }, { status: 403 })
            }
            return allow(request, path, video, resolved)
        }

        const viewer = resolved.viewer
        const viewerRole = watchRole(viewer.role)
        const [workspaceMember, folder] = viewer.userId
            ? await Promise.all([
                db.workspaceMember.findUnique({
                    where: { workspaceId_userId: { workspaceId: video.workspaceId, userId: viewer.userId } },
                    select: { userId: true },
                }),
                video.folderID == null
                    ? null
                    : db.folder.findUnique({
                        where: { id: video.folderID },
                        select: {
                            visibility: true,
                            ownerId: true,
                            members: { where: { userId: viewer.userId }, select: { userId: true } },
                        },
                    }),
            ])
            : [null, null]
        const workspaceIds = workspaceMember ? [video.workspaceId] : []
        const folderIds =
            workspaceMember && folder && viewer.userId && video.folderID != null && canAccessFolder(viewer.userId, folder)
                ? [video.folderID]
                : []
        if (!canWatchVideo({ id: viewer.userId, role: viewerRole, workspaceIds, folderIds }, video)) {
            return denied(viewer)
        }

        if (video.visibility === VideoVisibility.PUBLIC && (await getSiteSettings()).requireApiKeyForPublic) {
            if (resolved.via === "api-key" || resolved.via === "playback") return allow(request, path, video, resolved)
            return NextResponse.json({ error: "API key required" }, { status: 401 })
        }

        return allow(request, path, video, resolved)
    } catch (error) {
        log.error("Video access check error", { err: error })
        return NextResponse.json({ error: "Internal server error" }, { status: 500 })
    }
}

/** Delegates HEAD auth checks to `GET` and returns only the status and headers. */
export async function HEAD(request: NextRequest) {
    const response = await GET(request)
    return new NextResponse(null, {
        status: response.status,
        headers: response.headers,
    })
}
