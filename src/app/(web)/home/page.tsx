import { ROUTES } from "@/lib/routes"
import { fetchWorkspaceHome } from "@/app/action/video"
import { VideoGrid } from "@/components/video-grid"
import { getSiteSettings } from "@/lib/site-settings"
import { FolderClosed, Lock, Upload } from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

function videoCount(count: number) {
    return `${count} ${count === 1 ? "video" : "videos"}`
}

/** Signed-in workspace home page showing watchable videos grouped by folder; redirects guests or unauthenticated users to `/explore`. */
export default async function HomePage() {
    const [home, settings] = await Promise.all([fetchWorkspaceHome(), getSiteSettings()])
    if (!home) redirect(ROUTES.explore)

    const openFolders = home.folders.filter((folder) => !folder.locked)
    const filledFolders = openFolders.filter((folder) => folder.videos.length > 0)
    const lockedFolders = home.folders.filter((folder) => folder.locked)
    const nothingYet = home.videos.length === 0 && filledFolders.length === 0

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

            <header>
                <h1 className="truncate text-3xl font-bold tracking-tight sm:text-4xl">{home.workspace.name}</h1>
                <p className="mt-2 text-muted-foreground">Videos you can watch in this workspace.</p>
            </header>

            {openFolders.length > 0 ? (
                <nav aria-label="Folders" className="mt-8 flex flex-wrap items-center gap-2">
                    {openFolders.slice(0, 8).map((folder) => (
                        <Link
                            key={folder.id}
                            href={ROUTES.folder(folder.publicId)}
                            className="inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors hover:border-foreground/30 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <FolderClosed size={14} aria-hidden className="shrink-0 text-muted-foreground" />
                            <span className="truncate">{folder.name}</span>
                            <span className="text-muted-foreground tabular-nums">{folder.videos.length}</span>
                        </Link>
                    ))}
                    <Link
                        href={ROUTES.folders}
                        className="rounded-full px-3 py-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        All folders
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
                            <span className="block text-lg font-semibold">Upload your first video</span>
                            <span className="mt-1 block max-w-[60ch] text-sm text-muted-foreground">
                                It&apos;s encoded in the background and shows up here when it&apos;s ready. New uploads can be watched by everyone in this workspace until you change who can watch.
                            </span>
                        </span>
                    </Link>
                ) : (
                    <div className="mt-10 rounded-2xl border px-6 py-12 sm:px-10">
                        <p className="text-lg font-semibold">No videos you can watch yet</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Videos shared with you in this workspace show up here. In the meantime, browse{" "}
                            <Link href={ROUTES.explore} className="font-medium text-foreground underline underline-offset-4">
                                public videos
                            </Link>
                            .
                        </p>
                    </div>
                )
            ) : null}

            {home.videos.length > 0 ? (
                <section className="mt-12" aria-labelledby="loose-videos">
                    <div className="mb-5 flex items-baseline gap-3">
                        <h2 id="loose-videos" className="text-lg font-semibold">
                            {filledFolders.length > 0 ? "Not in a folder" : "Videos"}
                        </h2>
                        <span className="text-sm text-muted-foreground">{videoCount(home.videos.length)}</span>
                    </div>
                    <VideoGrid videos={home.videos} hoverPreview={settings.homeHoverPreview} />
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
                            <span className="shrink-0 text-sm text-muted-foreground">{videoCount(folder.videos.length)}</span>
                        </div>
                        <Link
                            href={ROUTES.folder(folder.publicId)}
                            className="shrink-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                        >
                            Open folder
                        </Link>
                    </div>
                    <VideoGrid videos={folder.videos} hoverPreview={settings.homeHoverPreview} />
                </section>
            ))}

            {lockedFolders.length > 0 ? (
                <section className="mt-14 border-t pt-8" aria-labelledby="locked-folders">
                    <h2 id="locked-folders" className="text-lg font-semibold">Folders you are not in</h2>
                    <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">
                        As the workspace owner you can see these folders exist. Ask a folder&apos;s creator to add you to open it.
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
