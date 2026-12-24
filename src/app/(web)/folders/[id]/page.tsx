import { fetchFolderPage } from "@/app/action/video"
import { Button } from "@/components/ui/button"
import { VideoGrid } from "@/components/video-grid"
import { ROUTES } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { ArrowLeft, FolderClosed, Upload } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

/** Folder detail page showing watchable videos inside a folder; returns 404 if the folder does not exist or the viewer lacks access. */
export default async function FolderDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!id.trim()) notFound()

    const [data, settings] = await Promise.all([fetchFolderPage(id), getSiteSettings()])
    if (!data) notFound()

    return (
        <main className="flex min-h-screen flex-col py-24 px-4">
            <div className="mx-auto w-full max-w-7xl space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-2">
                        <Link
                            href={ROUTES.home}
                            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                        >
                            <ArrowLeft size={16} />
                            Back to home
                        </Link>
                        <h1 className="flex items-center gap-2.5 text-3xl font-bold">
                            <FolderClosed size={28} className="text-primary" />
                            {data.folder.name}
                        </h1>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" asChild>
                            <Link href={ROUTES.folders}>All folders</Link>
                        </Button>
                        {data.canUpload && (
                            <Button asChild>
                                <Link href={ROUTES.upload} className="flex items-center gap-2">
                                    <Upload size={18} />
                                    Upload
                                </Link>
                            </Button>
                        )}
                    </div>
                </div>

                <VideoGrid
                    videos={data.videos}
                    hoverPreview={settings.homeHoverPreview}
                    empty={<p className="py-12 text-center text-muted-foreground">No videos in this folder yet.</p>}
                />
            </div>
        </main>
    )
}
