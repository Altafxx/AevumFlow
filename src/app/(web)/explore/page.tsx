import Link from "next/link";
import { X } from "lucide-react";
import { fetchExploreVideos } from "../../action/video";
import { getSiteSettings } from "@/lib/site-settings";
import { VideoGrid } from "@/components/video-grid";
import { ROUTES } from "@/lib/routes";
import { normalizeTag } from "@/lib/video-tags";

/** Public explore page listing Public-scope videos from all workspaces, newest first, with optional `?tag=` filtering. */
export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const { tag } = await searchParams;
  const activeTag = tag ? normalizeTag(tag) : null;
  const [videos, settings] = await Promise.all([
    fetchExploreVideos(activeTag ?? undefined),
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
        {activeTag ? (
          <div className="mt-4 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-sm font-medium">
              #{activeTag}
              <Link
                href={ROUTES.explore}
                aria-label={`Clear #${activeTag} filter`}
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Link>
            </span>
          </div>
        ) : null}
      </header>

      <section aria-label="Public videos" className="mt-10">
        <VideoGrid
          videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
          hoverPreview={settings.homeHoverPreview}
          empty={
            <div className="rounded-2xl border px-6 py-12 sm:px-10">
              <p className="text-lg font-semibold">
                {activeTag ? `No public videos tagged #${activeTag}` : "No public videos yet"}
              </p>
              <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
                {activeTag
                  ? "Try clearing the tag filter to see all public videos."
                  : "When someone sets a video's audience to Public, it shows up here for everyone."}
              </p>
            </div>
          }
        />
      </section>
    </main>
  );
}
