import { fetchExploreVideos } from "../../action/video";
import { getSiteSettings } from "@/lib/site-settings";
import { VideoGrid } from "@/components/video-grid";

/** Public explore page listing Public-scope videos from all workspaces, newest first. */
export default async function ExplorePage() {
  const [videos, settings] = await Promise.all([
    fetchExploreVideos(),
    getSiteSettings(),
  ]);

  return (
    <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
      <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

      <header>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Explore</h1>
        <p className="mt-2 text-muted-foreground">
          Public videos from every workspace, newest first.
        </p>
      </header>

      <section aria-label="Public videos" className="mt-10">
        <VideoGrid
          videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
          hoverPreview={settings.homeHoverPreview}
          empty={
            <div className="rounded-2xl border px-6 py-12 sm:px-10">
              <p className="text-lg font-semibold">No public videos yet</p>
              <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
                When someone sets a video&apos;s audience to Public, it shows up here for everyone.
              </p>
            </div>
          }
        />
      </section>
    </main>
  );
}
