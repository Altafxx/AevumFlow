import { AvatarUploader } from "@/components/avatar-uploader"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { VideoGrid } from "@/components/video-grid"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"
import { getSiteSettings } from "@/lib/site-settings"
import { visibleVideoWhere } from "@/lib/video-visibility"
import { Lock, Upload } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

/** Public user profile page at `/u/[username]` showing watchable videos and stats, or a private notice when `User.isPrivate` is enabled for other visitors. */
export default async function UserProfilePage({
    params,
}: {
    params: Promise<{ username: string }>
}) {
    const { username: rawUsername } = await params
    const username = decodeURIComponent(rawUsername).replace(/^@+/, "").trim().toLowerCase()
    if (!username) {
        notFound()
    }

    const profileUser = await db.user.findUnique({
        where: { username },
        select: {
            id: true,
            name: true,
            username: true,
            image: true,
            isPrivate: true,
        },
    })

    if (!profileUser) {
        notFound()
    }

    const actor = await getActor()
    const isOwnProfile = actor.id === profileUser.id
    const isHiddenPrivateProfile = profileUser.isPrivate && !isOwnProfile

    const [videos, settings] = isHiddenPrivateProfile
        ? [[], null]
        : await Promise.all([
            db.video.findMany({
                where: {
                    AND: [
                        visibleVideoWhere(actor),
                        { ownerId: profileUser.id },
                    ],
                },
                orderBy: { createdAt: "desc" },
                include: {
                    versions: true,
                    folder: true,
                    workspace: { select: { name: true } },
                },
            }),
            getSiteSettings(),
        ])

    const { t, locale } = await getServerTranslations()
    const totalViews = videos.reduce((sum, video) => sum + video.viewCount, 0)
    const displayName = profileUser.name?.trim() || `@${profileUser.username}`

    const stats = [
        { value: videos.length, label: t(videos.length === 1 ? "media.profile.videos.one" : "media.profile.videos.other") },
        { value: totalViews, label: t(totalViews === 1 ? "media.profile.views.one" : "media.profile.views.other") },
    ]

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex min-w-0 items-center gap-5 sm:gap-7">
                    {isOwnProfile ? (
                        <AvatarUploader
                            name={profileUser.name}
                            username={profileUser.username}
                            initialImage={profileUser.image}
                            size="xl"
                            compact
                            className="ring-2 ring-[#F5A524] ring-offset-4 ring-offset-background"
                        />
                    ) : (
                        <UserAvatar
                            name={profileUser.name}
                            username={profileUser.username}
                            image={profileUser.image}
                            size="xl"
                        />
                    )}
                    <div className="min-w-0">
                        <h1 className="truncate text-3xl font-bold tracking-tight sm:text-4xl">{displayName}</h1>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <p className="truncate text-muted-foreground">@{profileUser.username}</p>
                            {profileUser.isPrivate ? (
                                <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                                    <Lock className="h-3 w-3" aria-hidden />
                                    {t("media.profile.private")}
                                </span>
                            ) : null}
                        </div>
                        {!isHiddenPrivateProfile ? (
                            <dl className="mt-3 flex gap-6 text-sm">
                                {stats.map((stat) => (
                                    <div key={stat.label} className="flex flex-row-reverse items-baseline justify-end gap-1.5">
                                        <dt className="text-muted-foreground">{stat.label}</dt>
                                        <dd className="font-semibold tabular-nums">{stat.value.toLocaleString(locale)}</dd>
                                    </div>
                                ))}
                            </dl>
                        ) : null}
                    </div>
                </div>

                {isOwnProfile ? (
                    <Button asChild variant="outline" className="self-start sm:self-auto">
                        <Link href={ROUTES.settings}>{t("media.profile.edit")}</Link>
                    </Button>
                ) : null}
            </header>

            <section className="mt-12 border-t pt-8" aria-labelledby="profile-videos">
                {isHiddenPrivateProfile ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
                        <Lock className="h-8 w-8 text-muted-foreground" aria-hidden />
                        <h2 id="profile-videos" className="mt-4 text-lg font-semibold">
                            {t("media.profile.privateTitle")}
                        </h2>
                        <p className="mt-1 max-w-md text-sm text-muted-foreground">
                            {t("media.profile.privateBody", { username: profileUser.username ?? "" })}
                        </p>
                    </div>
                ) : (
                    <>
                        <h2 id="profile-videos" className="mb-5 text-lg font-semibold">
                            {isOwnProfile ? t("media.profile.yourVideos") : t("home.videos")}
                        </h2>
                        <VideoGrid
                            videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
                            hoverPreview={settings!.homeHoverPreview}
                    empty={
                        isOwnProfile ? (
                            <Link
                                href={ROUTES.upload}
                                className="flex flex-col items-start gap-4 rounded-2xl border-2 border-dashed px-6 py-12 transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:px-10"
                            >
                                <span aria-hidden className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <Upload size={20} />
                                </span>
                                <span>
                                    <span className="block text-lg font-semibold">{t("home.uploadFirst.title")}</span>
                                    <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                                        {t("media.profile.uploadFirstBody")}
                                    </span>
                                </span>
                            </Link>
                        ) : (
                            <div className="rounded-2xl border px-6 py-12 sm:px-10">
                                <p className="text-lg font-semibold">{t("media.profile.empty.title")}</p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {t("media.profile.empty.body", { name: displayName })}
                                </p>
                            </div>
                        )
                    }
                />
                    </>
                )}
            </section>
        </main>
    )
}
