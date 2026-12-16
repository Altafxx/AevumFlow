import { NextRequest, NextResponse } from "next/server"
import { getToken } from "next-auth/jwt"
import { db } from "@/lib/db-client"
import { viewerForApiKey } from "@/lib/api-key"
import { verifyPlaybackToken, videoFileKey } from "@/lib/playback-token"
import { isMasterPlaylist, playbackViewerKey, recordPlayback } from "@/lib/playback-stats"
import { getSiteSettings } from "@/lib/site-settings"

type Viewer = {
    userId: string | null
    role: string | null
}

type ResolvedViewer =
    | { error: NextResponse }
    | { via: "api-key"; viewer: Viewer; apiKeyId: string }
    | { via: "session"; viewer: Viewer }
    | { via: "playback"; viewer: Viewer; fileKey: string }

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

async function resolveViewer(request: NextRequest): Promise<ResolvedViewer> {
    const apiKey = readApiKey(request)
    if (apiKey) {
        if (apiKey.startsWith("afp.")) {
            const playback = verifyPlaybackToken(apiKey)
            if (!playback) {
                return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
            }
            return {
                via: "playback",
                fileKey: playback.fileKey,
                viewer: { userId: playback.userId, role: null },
            }
        }

        const viewer = await viewerForApiKey(apiKey)
        if (!viewer) {
            return { error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }) }
        }
        return { via: "api-key", apiKeyId: viewer.apiKeyId, viewer }
    }

    const token = await getToken({ req: request })
    return {
        via: "session",
        viewer: {
            userId: typeof token?.sub === "string" ? token.sub : null,
            role: typeof token?.role === "string" ? token.role : null,
        },
    }
}

function parseAllowed(raw: string | null) {
    if (!raw) return []
    try {
        const parsed = JSON.parse(raw) as unknown
        if (!Array.isArray(parsed)) return []
        return parsed.filter((id): id is string => typeof id === "string")
    } catch (error) {
        console.error("Error parsing allowedUsers:", error)
        return []
    }
}

function userAllowed(userId: string | null, ownerId: string | null, allowedUsers: string | null) {
    if (!userId) return false
    if (ownerId != null && ownerId === userId) return true
    return parseAllowed(allowedUsers).includes(userId)
}

function granted() {
    return NextResponse.json({ access: "granted" }, { status: 200 })
}

async function allow(
    request: NextRequest,
    originalUri: string,
    videoId: number,
    resolved: Exclude<ResolvedViewer, { error: NextResponse }>,
) {
    if (isMasterPlaylist(originalUri)) {
        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
            || request.headers.get("x-real-ip")
        try {
            await recordPlayback({
                videoId,
                viewerKey: playbackViewerKey({
                    apiKeyId: resolved.via === "api-key" ? resolved.apiKeyId : null,
                    userId: resolved.viewer.userId,
                    ip,
                }),
                apiKeyId: resolved.via === "api-key" ? resolved.apiKeyId : null,
            })
        } catch (error) {
            console.error("Could not record playback", error)
        }
    }
    return granted()
}

function denied(viewer: Viewer) {
    if (!viewer.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }
    return NextResponse.json({ error: "Access denied" }, { status: 403 })
}

function isStaff(role: string | null) {
    return role === "SUPER_ADMIN" || role === "ADMIN"
}

export async function GET(request: NextRequest) {
    try {
        const originalUri = request.headers.get("x-original-uri") || request.nextUrl.pathname
        const videoPathMatch = originalUri.match(/^\/video\/(.+?)\.json/)
        if (!videoPathMatch) {
            return NextResponse.json({ error: "Invalid video path" }, { status: 400 })
        }

        let fileName = videoPathMatch[1]
        if (fileName.includes("/")) {
            fileName = fileName.split("/").pop() || ""
        }

        const resolved = await resolveViewer(request)
        if ("error" in resolved) return resolved.error
        const viewer = resolved.viewer

        const video = await db.video.findFirst({
            where: {
                path: { contains: `${fileName}.json` },
            },
            select: {
                id: true,
                path: true,
                isPublic: true,
                ownerId: true,
                allowedUsers: true,
                folder: {
                    select: {
                        isPublic: true,
                        ownerId: true,
                        allowedUsers: true,
                    },
                },
            },
        })

        if (!video) {
            return NextResponse.json({ error: "Video not found" }, { status: 404 })
        }

        if (video.isPublic && (!video.folder || video.folder.isPublic)) {
            if ((await getSiteSettings()).requireApiKeyForPublic) {
                if (resolved.via === "api-key") return allow(request, originalUri, video.id, resolved)
                if (resolved.via === "playback" && resolved.fileKey === videoFileKey(video.path)) {
                    return allow(request, originalUri, video.id, resolved)
                }
                return NextResponse.json({ error: "API key required" }, { status: 401 })
            }
            return allow(request, originalUri, video.id, resolved)
        }

        if (isStaff(viewer.role)) return allow(request, originalUri, video.id, resolved)

        if (video.isPublic) {
            if (video.folder && userAllowed(viewer.userId, video.folder.ownerId, video.folder.allowedUsers)) {
                return allow(request, originalUri, video.id, resolved)
            }
            return denied(viewer)
        }

        if (userAllowed(viewer.userId, video.ownerId, video.allowedUsers)) {
            return allow(request, originalUri, video.id, resolved)
        }
        if (video.folder && userAllowed(viewer.userId, video.folder.ownerId, video.folder.allowedUsers)) {
            return allow(request, originalUri, video.id, resolved)
        }
        return denied(viewer)
    } catch (error) {
        console.error("Video access check error:", error)
        return NextResponse.json({ error: "Internal server error" }, { status: 500 })
    }
}

export async function HEAD(request: NextRequest) {
    const response = await GET(request)
    return new NextResponse(null, {
        status: response.status,
        headers: response.headers,
    })
}
