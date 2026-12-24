import Link from "next/link";
import { X } from "lucide-react";
import { fetchExploreVideos } from "../../action/video-reads";
import { getSiteSettings } from "@/lib/site-settings";
import { VideoGrid } from "@/components/video-grid";
import { PaginationNav } from "@/components/pagination-nav";
import { ROUTES } from "@/lib/routes";
import { normalizeTag } from "@/lib/video-tags";
import { parsePage } from "@/lib/pagination";
import type { Metadata } from "next";
import { getServerTranslations } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  return { title: `${t("nav.explore")} · AevumFlow` };
}

/** Public explore page listing Public-scope videos from all workspaces, newest first, one page at a time, with optional `?tag=` filtering. */
export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ tag?: string; page?: string }> }) {
  const { tag, page: pageParam } = await searchParams;
  const activeTag = tag ? normalizeTag(tag) : null;
  const page = parsePage(pageParam);
  const [{ items: videos, hasNext }, settings, { t }] = await Promise.all([
    fetchExploreVideos(activeTag ?? undefined, page),
    getSiteSettings(),
    getServerTranslations(),
  ]);

  const pageHref = (next: number) => (activeTag
    ? `${ROUTES.explore}?tag=${encodeURIComponent(activeTag)}&page=${next}`
    : `${ROUTES.explore}?page=${next}`);

  return (
    <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
      <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

      <header>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("explore.title")}</h1>
        <p className="mt-2 text-muted-foreground">
          {t("explore.subtitle")}
        </p>
        {activeTag ? (
          <div className="mt-4 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-sm font-medium">
              #{activeTag}
              <Link
                href={ROUTES.explore}
                aria-label={t("explore.clearTag", { tag: activeTag })}
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Link>
            </span>
          </div>
        ) : null}
      </header>

      <section aria-label={t("explore.section")} className="mt-10">
        <VideoGrid
          videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
          hoverPreview={settings.homeHoverPreview}
          empty={
            <div className="rounded-2xl border px-6 py-12 sm:px-10">
              <p className="text-lg font-semibold">
                {activeTag ? t("explore.empty.tagTitle", { tag: activeTag }) : t("explore.empty.title")}
              </p>
              <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
                {activeTag
                  ? t("explore.empty.tagBody")
                  : t("explore.empty.body")}
              </p>
            </div>
          }
        />
        <PaginationNav page={page} hasNext={hasNext} hrefFor={pageHref} />
      </section>
    </main>
  );
}
