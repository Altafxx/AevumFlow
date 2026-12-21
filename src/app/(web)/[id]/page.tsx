import { fetchVideoByIDWithAuth } from "@/app/action/video";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { VideoPlayerSlot } from "@/components/video-player-slot";
import VideoPermissions from "@/components/video-permissions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
// import { CardFooter } from "@/components/ui/card";
import { notFound } from "next/navigation";
import { Clock, FolderIcon, Loader2 } from "lucide-react";
// import { Share2, Heart, MessageSquare } from "lucide-react";
// import { Button } from "@/components/ui/button";
import Link from "next/link";
import Image from "next/image";
import { getActor } from "@/lib/access";
import { canManageWorkspaceItem, isFolderMember, workspaceRoleFor } from "@/lib/workspace";
import { VideoManage } from "@/components/video-manage";
import { PlaybackUrl } from "@/components/playback-url";
import { createPlaybackToken } from "@/lib/playback-token";
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path";
import { getSiteSettings } from "@/lib/site-settings";
import { headers } from "next/headers";

export const dynamic = "force-dynamic"

const getResolutionHeight = (resolution: string): number => {
    if (resolution.toLowerCase() === '4k') return 2160;
    if (resolution.toLowerCase() === '2k') return 1440;
    return parseInt(resolution.toLowerCase().replace('p', ''));
};

async function playbackUrl(path: string) {
    const headerStore = await headers()
    const requestHost = headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? ""
    const forwardedProto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim()
    const proto = forwardedProto || (process.env.LOCALHOST === "true" ? "http" : "https")
    const configured = (process.env.NEXTAUTH_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "")

    // The proxy forwards the hostname without a port. Keep the port from the site URL.
    let host = requestHost
    try {
        const configuredUrl = new URL(configured)
        const hostname = requestHost.split(":")[0]
        if (hostname === configuredUrl.hostname && !requestHost.includes(":") && configuredUrl.port) {
            host = `${hostname}:${configuredUrl.port}`
        }
    } catch {
        host = requestHost
    }

    const origin = host ? `${proto}://${host}` : configured
    return `${origin}${path.startsWith("/") ? path : `/${path}`}`
}

export default async function VideoByID({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId < 1) notFound()

    // Get current user session
    const session = await getServerSession(authOptions);
    const actor = await getActor();
    const userId = actor.id ?? session?.user?.id;

    const video = await fetchVideoByIDWithAuth(numericId, userId);

    if (!video) notFound()

    const workspaceRole = await workspaceRoleFor(actor.id, video.workspaceId)
    const canUpdate = canManageWorkspaceItem(actor, video, workspaceRole, "VIDEO_UPDATE")
    const canDelete = canManageWorkspaceItem(actor, video, workspaceRole, "VIDEO_DELETE")

    // Sort versions by resolution
    const sortedVersions = [...(video.versions || [])].sort(
        (a, b) => getResolutionHeight(a.resolution) - getResolutionHeight(b.resolution)
    );

    const availableResolutions = video.versions
        .map(v => getResolutionHeight(v.resolution))
        .sort((a, b) => b - a); // Sort in descending order

    const streamUrl = video.path ? await playbackUrl(video.path) : null
    const settings = await getSiteSettings()
    const publicPlaybackNeedsKey = settings.requireApiKeyForPublic && video.visibility === "PUBLIC"
    const folderName = video.folder && (await isFolderMember(userId ?? null, video.folder.id)) ? video.folder.name : null
    const guestNeedsKey = publicPlaybackNeedsKey && !userId
    const playerSrc = video.path && publicPlaybackNeedsKey && userId
        ? `${video.path}?key=${encodeURIComponent(createPlaybackToken(userId, video.path))}`
        : video.path

    return (
        <main className="flex flex-col min-h-screen py-24 px-4 space-y-8">
            <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-3 space-y-6">
                    {/* Video Player Section */}
                    <div className="rounded-xl overflow-hidden bg-card/50 backdrop-blur-xs border">
                        {playerSrc && !video.isProcessing && !guestNeedsKey ? (
                            <VideoPlayerSlot src={playerSrc} title={video.title} availableResolutions={availableResolutions} />
                        ) : guestNeedsKey ? (
                            <div className="aspect-video bg-card/50 flex items-center justify-center px-6 text-center">
                                <p className="max-w-md text-sm text-muted-foreground">
                                    This public video needs an API key. Sign in to watch it here, or add{" "}
                                    <span className="font-mono text-foreground">?key=</span> to the playback URL.
                                </p>
                            </div>
                        ) : (
                            <div className="aspect-video bg-card/50 backdrop-blur-xs relative">
                                <Image
                                    src={video.thumbnail ? `http://${process.env.MINIO_ENDPOINT}:${process.env.MINIO_PORT}${video.thumbnail}.webp` : placeholderThumbnailUrl}
                                    alt={video?.title}
                                    fill
                                    unoptimized={!video.thumbnail}
                                    className="object-cover"
                                />
                                <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                    {video.isProcessing ? (
                                        <div className="flex items-center gap-2 text-white">
                                            <Loader2 className="w-6 h-6 animate-spin" />
                                            <span>Processing video...</span>
                                        </div>
                                    ) : (
                                        <div className="text-muted-foreground">Video not available</div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Video Info Card */}
                    <Card className="bg-card/50 backdrop-blur-xs border">
                        <CardHeader className="space-y-4">
                            <div className="flex items-center justify-between">
                                <h1 className="text-2xl font-bold">{video?.title}</h1>
                                {folderName && (
                                    <Link href="/folders" className="flex items-center gap-2 text-sm bg-primary/10 text-primary rounded-full px-4 py-2 hover:bg-primary/20 transition-colors">
                                        <FolderIcon size={16} />
                                        {folderName}
                                    </Link>
                                )}
                            </div>
                            <div className="flex items-center gap-4 text-sm text-muted-foreground">
                                <div className="flex items-center gap-2">
                                    <span>{video.viewCount.toLocaleString()} {video.viewCount === 1 ? "view" : "views"}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Clock size={16} />
                                    {new Date(video?.createdAt).toLocaleDateString(undefined, {
                                        year: 'numeric',
                                        month: 'long',
                                        day: 'numeric'
                                    })}
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <p className="text-muted-foreground whitespace-pre-wrap">
                                {video?.description || "No description provided."}
                            </p>
                            {streamUrl && <PlaybackUrl url={streamUrl} requireApiKey={publicPlaybackNeedsKey} />}
                            {/* <div className="flex items-center gap-3">
                                <Button variant="secondary" size="sm" className="gap-2">
                                    <Heart size={16} />
                                    Like
                                </Button>
                                <Button variant="secondary" size="sm" className="gap-2">
                                    <Share2 size={16} />
                                    Share
                                </Button>
                                <Button variant="secondary" size="sm" className="gap-2">
                                    <MessageSquare size={16} />
                                    Comment
                                </Button>
                            </div> */}
                        </CardContent>
                    </Card>

                    {/* Available Resolutions Card */}
                    <Card className="bg-card/50 backdrop-blur-xs border">
                        <CardHeader>
                            <h2 className="text-xl font-semibold">Available Resolutions</h2>
                        </CardHeader>
                        <CardContent>
                            <div className="flex flex-wrap gap-2">
                                {sortedVersions.map((version) => (
                                    <div
                                        key={version.id}
                                        className="px-3 py-1.5 bg-primary/10 text-primary rounded-full text-sm"
                                    >
                                        {version.resolution}
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    {/* Video Permissions Card */}
                    {(canUpdate || canDelete) && (
                        <VideoManage
                            videoId={video.id}
                            title={video.title}
                            description={video.description ?? ""}
                            canUpdate={canUpdate}
                            canDelete={canDelete}
                        />
                    )}

                    <VideoPermissions
                        videoId={video.id}
                        visibility={video.visibility}
                        inFolder={video.folderID != null}
                        allowedUsers={video.allowedUsers ? JSON.parse(video.allowedUsers) : []}
                        isOwner={video.ownerId === userId}
                    />
                </div>

                {/* Sidebar */}
                {/* <div className="space-y-6">
                    <div className="sticky top-24">
                        <h3 className="text-lg font-medium mb-4">Related Videos</h3>
                        <div className="space-y-4">
                            <div className="text-sm text-muted-foreground text-center py-8">
                                Coming soon...
                            </div>
                        </div>
                    </div>
                </div> */}
            </div>
        </main>
    );
}
