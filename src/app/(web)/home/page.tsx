import { ROUTES } from "@/lib/routes"
import { fetchWorkspaceHome } from "@/app/action/video"
import { Button } from "@/components/ui/button"
import { VideoGrid } from "@/components/video-grid"
import { getSiteSettings } from "@/lib/site-settings"
import { FolderClosed, Lock, Upload } from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function HomePage() {
    const [home, settings] = await Promise.all([fetchWorkspaceHome(), getSiteSettings()])
    if (!home) redirect(ROUTES.explore)

    const openFolders = home.folders.filter((folder) => !folder.locked)
    const lockedFolders = home.folders.filter((folder) => folder.locked)
    const nothingYet = home.videos.length === 0 && openFolders.every((folder) => folder.videos.length === 0)

    return (
        <main className="flex min-h-screen flex-col py-24 px-4">
            <div className="mx-auto w-full max-w-7xl space-y-12">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold">{home.workspace.name}</h1>
                        <p className="text-muted-foreground">Videos you can watch in this workspace.</p>
                    </div>
                    {home.canUpload && (
                        <Button asChild>
                            <Link href={ROUTES.upload} className="flex items-center gap-2">
                                <Upload size={18} />
                                Upload Video
                            </Link>
                        </Button>
                    )}
                </div>

                <section className="space-y-4" aria-labelledby="workspace-videos">
                    <h2 id="workspace-videos" className="text-xl font-semibold">Workspace</h2>
                    <VideoGrid
                        videos={home.videos}
                        hoverPreview={settings.homeHoverPreview}
                        empty={
                            <p className="py-8 text-center text-muted-foreground">
                                {nothingYet
                                    ? home.canUpload ? "No videos yet. Upload one to get started." : "No videos you can watch yet."
                                    : "No videos outside folders."}
                            </p>
                        }
                    />
                </section>

                {openFolders.map((folder) => (
                    <section key={folder.id} className="space-y-4" aria-labelledby={`folder-${folder.id}`}>
                        <h2 id={`folder-${folder.id}`} className="flex items-center gap-2 text-xl font-semibold">
                            <FolderClosed size={20} className="text-primary" />
                            {folder.name}
                        </h2>
                        <VideoGrid
                            videos={folder.videos}
                            hoverPreview={settings.homeHoverPreview}
                            empty={<p className="py-8 text-center text-muted-foreground">No videos in this folder.</p>}
                        />
                    </section>
                ))}

                {lockedFolders.length > 0 && (
                    <section className="space-y-4" aria-labelledby="locked-folders">
                        <div>
                            <h2 id="locked-folders" className="text-xl font-semibold">Folders you are not in</h2>
                            <p className="text-sm text-muted-foreground">
                                As the workspace owner you can see these folders exist. Ask a folder&apos;s creator to add you to open it.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {lockedFolders.map((folder) => (
                                <div key={folder.id} className="flex items-center gap-3 rounded-lg border bg-card/50 p-4 text-muted-foreground">
                                    <Lock size={18} />
                                    <span className="font-medium">{folder.name}</span>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </main>
    )
}
