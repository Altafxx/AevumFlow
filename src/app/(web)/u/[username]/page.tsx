import { AvatarUploader } from "@/components/avatar-uploader"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { VideoGrid } from "@/components/video-grid"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { ROUTES } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { visibleVideoWhere } from "@/lib/video-visibility"
import { Upload } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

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
        },
    })

    if (!profileUser) {
        notFound()
    }

    const actor = await getActor()
    const isOwnProfile = actor.id === profileUser.id

    const [videos, settings] = await Promise.all([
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

    const totalViews = videos.reduce((sum, video) => sum + video.viewCount, 0)
    const displayName = profileUser.name?.trim() || `@${profileUser.username}`

    const stats = [
        { value: videos.length, label: videos.length === 1 ? "video" : "videos" },
        { value: totalViews, label: totalViews === 1 ? "view" : "views" },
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
                        <p className="mt-1 truncate text-muted-foreground">@{profileUser.username}</p>
                        <dl className="mt-3 flex gap-6 text-sm">
                            {stats.map((stat) => (
                                <div key={stat.label} className="flex flex-row-reverse items-baseline justify-end gap-1.5">
                                    <dt className="text-muted-foreground">{stat.label}</dt>
                                    <dd className="font-semibold tabular-nums">{stat.value.toLocaleString()}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>

                {isOwnProfile ? (
                    <Button asChild variant="outline" className="self-start sm:self-auto">
                        <Link href={ROUTES.settings}>Edit profile</Link>
                    </Button>
                ) : null}
            </header>

            <section className="mt-12 border-t pt-8" aria-labelledby="profile-videos">
                <h2 id="profile-videos" className="mb-5 text-lg font-semibold">
                    {isOwnProfile ? "Your videos" : "Videos"}
                </h2>
                <VideoGrid
                    videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
                    hoverPreview={settings.homeHoverPreview}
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
                                    <span className="block text-lg font-semibold">Upload your first video</span>
                                    <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                                        Videos you upload show up here for anyone who&apos;s allowed to watch them.
                                    </span>
                                </span>
                            </Link>
                        ) : (
                            <div className="rounded-2xl border px-6 py-12 sm:px-10">
                                <p className="text-lg font-semibold">No videos to show</p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {displayName} has no videos you can watch yet.
                                </p>
                            </div>
                        )
                    }
                />
            </section>
        </main>
    )
}
