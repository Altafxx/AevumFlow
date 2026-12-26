import { ROUTES } from "@/lib/routes"
import { fetchVideoByIDWithAuth } from "@/lib/video-queries";
import { VideoPlayerSlot } from "@/components/video-player-slot";
import VideoPermissions from "@/components/video-permissions";
import { UserAvatar } from "@/components/user-avatar";
import { relativeTimeLabel } from "@/lib/relative-time";
import { notFound } from "next/navigation";
import { FolderClosed } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { getActor } from "@/lib/access";
import { canManageWorkspaceItem, isContributingOwner, isFolderMember, workspaceRoleFor } from "@/lib/workspace";
import { VideoManage } from "@/components/video-manage";
import { PlaybackUrl } from "@/components/playback-url";
import { createPlaybackToken } from "@/lib/playback-token";
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path";
import { videoThumbnailUrl } from "@/lib/thumbnail-storage";
import { getSiteSettings } from "@/lib/site-settings";
import { headers } from "next/headers";
import { VideoVisibility } from "@/lib/video-visibility"
import { Permission } from "@/lib/permission-map"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

const getResolutionHeight = (resolution: string): number => {
    if (resolution.toLowerCase() === '4k') return 2160;
    if (resolution.toLowerCase() === '2k') return 1440;
    return parseInt(resolution.toLowerCase().replace('p', ''));
};

/** Builds the external playback URL for a video path, preserving the configured port when behind a reverse proxy. */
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

/** Video watch page displaying the HLS player, metadata, audience controls, and playback URL; returns 404 if the viewer cannot watch the video. */
export default async function VideoByID({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (!id.trim()) notFound()

    const actor = await getActor();
    const userId = actor.id;

    const video = await fetchVideoByIDWithAuth(id);

    if (!video) notFound()

    const workspaceRole = await workspaceRoleFor(actor.id, video.workspaceId)
    const canUpdate = canManageWorkspaceItem(actor, video, workspaceRole, Permission.VIDEO_UPDATE)
    const canDelete = canManageWorkspaceItem(actor, video, workspaceRole, Permission.VIDEO_DELETE)

    // Sort versions by resolution
    const sortedVersions = [...(video.versions || [])].sort(
        (a, b) => getResolutionHeight(a.resolution) - getResolutionHeight(b.resolution)
    );

    const availableResolutions = video.versions
        .map(v => getResolutionHeight(v.resolution))
        .sort((a, b) => b - a); // Sort in descending order

    const streamUrl = video.path ? await playbackUrl(video.path) : null
    const settings = await getSiteSettings()
    const publicPlaybackNeedsKey = settings.requireApiKeyForPublic && video.visibility === VideoVisibility.PUBLIC
    const folderName = video.folder && (await isFolderMember(userId ?? null, video.folder.id)) ? video.folder.name : null
    const playerSrc = video.path && publicPlaybackNeedsKey
        ? `${video.path}?key=${encodeURIComponent(createPlaybackToken(userId ?? null, video.path, null, null))}`
        : video.path

    const createdAt = new Date(video.createdAt)
    const owner = video.owner ?? { name: null, username: null, image: null }
    const { t, locale } = await getServerTranslations()
    const ownerName = owner.name?.trim() || (owner.username ? `@${owner.username}` : t("media.unknownUploader"))

    return (
        <main className="relative isolate mx-auto w-full max-w-6xl pb-24 pt-6 sm:pt-10">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <div className="overflow-hidden rounded-xl bg-[#1B1F3A] shadow-[0_30px_60px_-30px_rgba(27,31,58,0.6)]">
                {playerSrc && !video.isProcessing ? (
                    <VideoPlayerSlot src={playerSrc} title={video.title} availableResolutions={availableResolutions} />
                ) : (
                    <div className="relative aspect-video">
                        <Image
                            src={videoThumbnailUrl(video) ?? placeholderThumbnailUrl}
                            alt=""
                            fill
                            unoptimized
                            className="object-cover opacity-60"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A] to-transparent px-5 pb-5 pt-24 text-white sm:px-8 sm:pb-7">
                            {video.isProcessing ? (
                                <>
                                    <p className="font-semibold">{t("video.processing")}</p>
                                    <p className="mt-1 text-sm text-white/70">{t("media.watch.processingBody")}</p>
                                    <div className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/20">
                                        <div className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <p className="font-semibold">{t("media.watch.cantPlay")}</p>
                                    <p className="mt-1 text-sm text-white/70">{t("media.watch.cantPlayBody")}</p>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <article className="min-w-0">
                    <div className="flex items-start justify-between gap-4">
                        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{video.title}</h1>
                        <VideoManage
                            videoId={video.id}
                            title={video.title}
                            description={video.description ?? ""}
                            tags={video.tags.map((entry) => entry.tag.name)}
                            canUpdate={canUpdate}
                            canDelete={canDelete}
                        />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-muted-foreground">
                        {owner.username ? (
                            <Link href={ROUTES.profile(owner.username)} className="group flex items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                <UserAvatar name={owner.name} username={owner.username} image={owner.image} size="sm" />
                                <span className="font-medium text-foreground underline-offset-4 group-hover:underline">{ownerName}</span>
                            </Link>
                        ) : (
                            <span className="flex items-center gap-2.5">
                                <UserAvatar name={owner.name} image={owner.image} size="sm" />
                                <span className="font-medium text-foreground">{ownerName}</span>
                            </span>
                        )}
                        <span className="tabular-nums">
                            {t(video.viewCount === 1 ? "media.watch.views.one" : "media.watch.views.other", { count: video.viewCount.toLocaleString(locale) })}
                        </span>
                        <time dateTime={createdAt.toISOString()} title={createdAt.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" })}>
                            {relativeTimeLabel(createdAt, undefined, locale)}
                        </time>
                        {folderName && video.folder ? (
                            <Link href={ROUTES.folder(video.folder.publicId)} className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline">
                                <FolderClosed size={14} aria-hidden />
                                {folderName}
                            </Link>
                        ) : null}
                    </div>

                    <div className="mt-6 border-t pt-6">
                        {video.description ? (
                            <p className="max-w-[70ch] whitespace-pre-wrap leading-relaxed">{video.description}</p>
                        ) : (
                            <p className="text-muted-foreground">{t("media.watch.noDescription")}</p>
                        )}
                        {video.tags.length > 0 ? (
                            <ul className="mt-4 flex flex-wrap gap-2" aria-label={t("media.watch.tagsLabel")}>
                                {video.tags.map((entry) => (
                                    <li key={entry.tag.name}>
                                        <Link
                                            href={`${ROUTES.explore}?tag=${encodeURIComponent(entry.tag.name)}`}
                                            className="inline-flex items-center rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                                        >
                                            #{entry.tag.name}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>
                </article>

                <aside className="min-w-0 space-y-8 lg:border-l lg:pl-10" aria-label={t("media.watch.detailsLabel")}>
                    <section aria-labelledby="who-can-watch">
                        <h2 id="who-can-watch" className="mb-3 text-sm font-semibold">{t("visibility.whoCanWatch")}</h2>
                        <VideoPermissions
                            videoId={video.id}
                            visibility={video.visibility}
                            inFolder={video.folderID != null}
                            allowedUsers={video.ownerId === userId ? video.allowedUsers.map((allowed) => allowed.userId) : []}
                            isOwner={isContributingOwner(actor, video, workspaceRole)}
                        />
                    </section>

                    {sortedVersions.length > 0 ? (
                        <section aria-labelledby="resolutions">
                            <h2 id="resolutions" className="mb-3 text-sm font-semibold">{t("media.watch.resolutions")}</h2>
                            <ul className="flex flex-wrap gap-1.5">
                                {sortedVersions.map((version) => (
                                    <li key={version.id} className="rounded-md border px-2 py-0.5 text-sm tabular-nums text-muted-foreground">
                                        {version.resolution}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}

                    {streamUrl ? (
                        <section>
                            <PlaybackUrl url={streamUrl} requireApiKey={publicPlaybackNeedsKey} />
                        </section>
                    ) : null}

                    <p className="text-sm text-muted-foreground">{t("media.watch.inWorkspace", { workspace: video.workspace.name })}</p>
                </aside>
            </div>
        </main>
    );
}
