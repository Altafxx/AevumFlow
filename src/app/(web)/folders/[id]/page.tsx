import { fetchFolderPage } from "@/app/action/video-reads"
import { PaginationNav } from "@/components/pagination-nav"
import { parsePage } from "@/lib/pagination"
import { Button } from "@/components/ui/button"
import { VideoGrid } from "@/components/video-grid"
import { ROUTES } from "@/lib/routes"
import { getSiteSettings } from "@/lib/site-settings"
import { getServerTranslations } from "@/lib/i18n/server"
import { ArrowLeft, FolderClosed, Upload } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

/** Folder detail page showing watchable videos inside a folder; returns 404 if the folder does not exist or the viewer lacks access. */
export default async function FolderDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
    const { id } = await params
    if (!id.trim()) notFound()
    const page = parsePage((await searchParams).page)

    const [data, settings, { t }] = await Promise.all([fetchFolderPage(id, page), getSiteSettings(), getServerTranslations()])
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
                            {t("upload.blocked.back")}
                        </Link>
                        <h1 className="flex items-center gap-2.5 text-3xl font-bold">
                            <FolderClosed size={28} className="text-primary" />
                            {data.folder.name}
                        </h1>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" asChild>
                            <Link href={ROUTES.folders}>{t("home.allFolders")}</Link>
                        </Button>
                        {data.canUpload && (
                            <Button asChild>
                                <Link href={ROUTES.upload} className="flex items-center gap-2">
                                    <Upload size={18} />
                                    {t("nav.upload")}
                                </Link>
                            </Button>
                        )}
                    </div>
                </div>

                <VideoGrid
                    videos={data.videos}
                    hoverPreview={settings.homeHoverPreview}
                    empty={<p className="py-12 text-center text-muted-foreground">{t("media.folders.detailEmpty")}</p>}
                />
                <PaginationNav page={page} hasNext={data.hasNext} hrefFor={(next) => `${ROUTES.folder(data.folder.publicId)}?page=${next}`} />
            </div>
        </main>
    )
}
