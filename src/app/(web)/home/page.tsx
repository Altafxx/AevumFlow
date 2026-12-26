import { ROUTES } from "@/lib/routes"
import { fetchWorkspaceHome, searchWorkspaceVideos } from "@/app/action/video-reads"
import { VideoGrid } from "@/components/video-grid"
import { PaginationNav } from "@/components/pagination-nav"
import { VideoSearchBar } from "@/components/video-search-bar"
import { getServerTranslations } from "@/lib/i18n/server"
import { getSiteSettings } from "@/lib/site-settings"
import { cn } from "@/lib/utils"
import { parsePage } from "@/lib/pagination"
import { hasVideoSearch, parseVideoSearch, videoSearchHref, videoSearchQuery, type VideoSearch } from "@/lib/video-search"
import { FolderClosed, Lock, Upload } from "lucide-react"
import Link from "next/link"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: `${t("nav.home")} · AevumFlow` }
}

/** While searching, Home shows one flat, paged list of every matching video the viewer can watch in the workspace. */
async function HomeSearchResults({ search, page }: { search: VideoSearch; page: number }) {
    const [results, settings, { t }] = await Promise.all([
        searchWorkspaceVideos(videoSearchQuery(search), page),
        getSiteSettings(),
        getServerTranslations(),
    ])
    if (!results) redirect(ROUTES.explore)
    const query = [...search.words, ...search.tags.map((tag) => `#${tag}`)].join(" ")
    const countKey = query
        ? (results.total === 1 ? "search.resultsFor.one" : "search.resultsFor.other")
        : (results.total === 1 ? "search.results.one" : "search.results.other")

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <header>
                <h1 className="truncate text-3xl font-bold tracking-tight sm:text-4xl">{results.workspace.name}</h1>
                <p className="mt-2 text-muted-foreground">{t("home.subtitle")}</p>
                <VideoSearchBar className="mt-6" />
            </header>
            <section className="mt-10" aria-labelledby="search-results">
                <h2 id="search-results" className={cn("mb-5 text-sm text-muted-foreground", results.total === 0 && "sr-only")}>
                    {t(countKey, { count: results.total, query })}
                </h2>
                <VideoGrid
                    videos={results.items}
                    hoverPreview={settings.homeHoverPreview}
                    empty={
                        <div className="rounded-2xl border px-6 py-12 sm:px-10">
                            <p className="text-lg font-semibold">{t("search.noResults.title")}</p>
                            <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{t("search.noResults.body")}</p>
                        </div>
                    }
                />
                <PaginationNav page={page} hasNext={results.hasNext} hrefFor={(next) => videoSearchHref(ROUTES.home, search, next)} />
            </section>
        </main>
    )
}

/** Signed-in workspace home page showing watchable videos grouped by folder (a preview of each) and the loose videos one page at a time; redirects guests or unauthenticated users to `/explore`. */
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = await searchParams
    const page = parsePage(params.page)
    const search = parseVideoSearch(params)
    if (hasVideoSearch(search)) return <HomeSearchResults search={search} page={page} />

    const [home, settings, { t }] = await Promise.all([fetchWorkspaceHome(page), getSiteSettings(), getServerTranslations()])
    if (!home) redirect(ROUTES.explore)

    const videoCount = (count: number) =>
        t(count === 1 ? "common.videoCount.one" : "common.videoCount.other", { count })

    const openFolders = home.folders.filter((folder) => !folder.locked)
    const filledFolders = openFolders.filter((folder) => folder.videoCount > 0)
    const lockedFolders = home.folders.filter((folder) => folder.locked)
    const nothingYet = home.looseTotal === 0 && filledFolders.length === 0

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header>
                <h1 className="truncate text-3xl font-bold tracking-tight sm:text-4xl">{home.workspace.name}</h1>
                <p className="mt-2 text-muted-foreground">{t("home.subtitle")}</p>
                {nothingYet ? null : <VideoSearchBar className="mt-6" />}
            </header>

            {openFolders.length > 0 ? (
                <nav aria-label={t("home.folders")} className="mt-8 flex flex-wrap items-center gap-2">
                    {openFolders.slice(0, 8).map((folder) => (
                        <Link
                            key={folder.id}
                            href={ROUTES.folder(folder.publicId)}
                            className="inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors hover:border-foreground/30 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <FolderClosed size={14} aria-hidden className="shrink-0 text-muted-foreground" />
                            <span className="truncate">{folder.name}</span>
                            <span className="text-muted-foreground tabular-nums">{folder.videoCount}</span>
                        </Link>
                    ))}
                    <Link
                        href={ROUTES.folders}
                        className="rounded-full px-3 py-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {t("home.allFolders")}
                    </Link>
                </nav>
            ) : null}

            {nothingYet ? (
                home.canUpload ? (
                    <Link
                        href={ROUTES.upload}
                        className="group mt-10 flex flex-col items-start gap-4 rounded-2xl border-2 border-dashed px-6 py-12 transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:px-10"
                    >
                        <span aria-hidden className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Upload size={20} />
                        </span>
                        <span>
                            <span className="block text-lg font-semibold">{t("home.uploadFirst.title")}</span>
                            <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                                {t("home.uploadFirst.body")}
                            </span>
                        </span>
                    </Link>
                ) : (
                    <div className="mt-10 rounded-2xl border px-6 py-12 sm:px-10">
                        <p className="text-lg font-semibold">{t("home.empty.title")}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {t("home.empty.body")}{" "}
                            <Link href={ROUTES.explore} className="font-medium text-foreground underline underline-offset-4">
                                {t("home.empty.link")}
                            </Link>
                            .
                        </p>
                    </div>
                )
            ) : null}

            {home.looseTotal > 0 ? (
                <section className="mt-12" aria-labelledby="loose-videos">
                    <div className="mb-5 flex items-baseline gap-3">
                        <h2 id="loose-videos" className="text-lg font-semibold">
                            {filledFolders.length > 0 ? t("home.notInFolder") : t("home.videos")}
                        </h2>
                        <span className="text-sm text-muted-foreground">{videoCount(home.looseTotal)}</span>
                    </div>
                    <VideoGrid videos={home.videos} hoverPreview={settings.homeHoverPreview} />
                    <PaginationNav page={page} hasNext={home.hasNext} hrefFor={(next) => videoSearchHref(ROUTES.home, search, next)} />
                </section>
            ) : null}

            {filledFolders.map((folder) => (
                <section key={folder.id} className="mt-14" aria-labelledby={`folder-${folder.id}`}>
                    <div className="mb-5 flex items-baseline justify-between gap-4">
                        <div className="flex min-w-0 items-baseline gap-3">
                            <h2 id={`folder-${folder.id}`} className="truncate text-lg font-semibold">
                                <Link href={ROUTES.folder(folder.publicId)} className="underline-offset-4 hover:underline">
                                    {folder.name}
                                </Link>
                            </h2>
                            <span className="shrink-0 text-sm text-muted-foreground">{videoCount(folder.videoCount)}</span>
                        </div>
                        <Link
                            href={ROUTES.folder(folder.publicId)}
                            className="shrink-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                        >
                            {t("home.openFolder")}
                        </Link>
                    </div>
                    <VideoGrid videos={folder.videos} hoverPreview={settings.homeHoverPreview} />
                </section>
            ))}

            {lockedFolders.length > 0 ? (
                <section className="mt-14 border-t pt-8" aria-labelledby="locked-folders">
                    <h2 id="locked-folders" className="text-lg font-semibold">{t("home.locked.title")}</h2>
                    <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">
                        {t("home.locked.body")}
                    </p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                        {lockedFolders.map((folder) => (
                            <li key={folder.id} className="inline-flex max-w-full items-center gap-2 rounded-full border border-dashed px-3 py-1.5 text-sm text-muted-foreground">
                                <Lock size={13} aria-hidden className="shrink-0" />
                                <span className="truncate">{folder.name}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </main>
    )
}
