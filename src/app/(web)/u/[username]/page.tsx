import { AvatarUploader } from "@/components/avatar-uploader"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { VideoGrid } from "@/components/video-grid"
import { getActor } from "@/lib/access"
import { db } from "@/lib/db-client"
import { ROUTES } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { visibleVideoWhere } from "@/lib/video-visibility"
import { Eye, Film, Settings } from "lucide-react"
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

    return (
        <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-10 px-4 py-24 sm:px-6">
            <section className="flex flex-col gap-6 rounded-xl border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    {isOwnProfile ? (
                        <AvatarUploader
                            name={profileUser.name}
                            username={profileUser.username}
                            initialImage={profileUser.image}
                            size="xl"
                        />
                    ) : (
                        <UserAvatar
                            name={profileUser.name}
                            username={profileUser.username}
                            image={profileUser.image}
                            size="xl"
                        />
                    )}
                    <div className="space-y-1.5">
                        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{displayName}</h1>
                        <p className="text-sm text-muted-foreground">@{profileUser.username}</p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-sm text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                                <Film className="h-4 w-4" />
                                {videos.length.toLocaleString()} {videos.length === 1 ? "video" : "videos"}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <Eye className="h-4 w-4" />
                                {totalViews.toLocaleString()} {totalViews === 1 ? "view" : "views"}
                            </span>
                        </div>
                    </div>
                </div>

                {isOwnProfile ? (
                    <div className="flex items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href={ROUTES.settings}>
                                <Settings className="mr-2 h-4 w-4" />
                                Edit profile
                            </Link>
                        </Button>
                    </div>
                ) : null}
            </section>

            <section className="space-y-4">
                <h2 className="text-xl font-semibold">Videos</h2>
                <VideoGrid
                    videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
                    hoverPreview={settings.homeHoverPreview}
                    empty={
                        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
                            <Film className="mb-3 h-8 w-8 text-muted-foreground" />
                            <p className="text-base font-medium">No videos to show</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {isOwnProfile
                                    ? "Videos you upload will appear on your profile."
                                    : "This user has no videos visible to you yet."}
                            </p>
                        </div>
                    }
                />
            </section>
        </main>
    )
}
