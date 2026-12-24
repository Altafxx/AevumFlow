import { fetchExploreVideos } from "../../action/video-reads";
import { getSiteSettings } from "@/lib/site-settings";
import { VideoGrid } from "@/components/video-grid";
import { PaginationNav } from "@/components/pagination-nav";
import { VideoSearchBar } from "@/components/video-search-bar";
import { ROUTES } from "@/lib/routes";
import { parsePage } from "@/lib/pagination";
import { hasVideoSearch, parseVideoSearch, videoSearchHref, videoSearchQuery } from "@/lib/video-search";
import type { Metadata } from "next";
import { getServerTranslations } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  return { title: `${t("nav.explore")} · AevumFlow` };
}

/** Public explore page listing Public-scope videos from all workspaces, newest first, one page at a time, narrowed by `?q=`, `?tag=`, and an upload date range. */
export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const search = parseVideoSearch(params);
  const page = parsePage(params.page);
  const [{ items: videos, hasNext }, settings, { t }] = await Promise.all([
    fetchExploreVideos(videoSearchQuery(search), page),
    getSiteSettings(),
    getServerTranslations(),
  ]);

  const onlyTag = search.tagParams.length === 1 && search.tags.length === 1 && search.words.length === 0 && !search.from && !search.to
    ? search.tagParams[0]
    : null;
  const [emptyTitle, emptyBody] = onlyTag
    ? [t("explore.empty.tagTitle", { tag: onlyTag }), t("explore.empty.tagBody")]
    : hasVideoSearch(search)
      ? [t("search.noResults.title"), t("search.noResults.body")]
      : [t("explore.empty.title"), t("explore.empty.body")];

  return (
    <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
      <div aria-hidden className="fixed inset-0 -z-10 bg-background" />

      <header>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("explore.title")}</h1>
        <p className="mt-2 text-muted-foreground">
          {t("explore.subtitle")}
        </p>
        <VideoSearchBar className="mt-6" />
      </header>

      <section aria-label={t("explore.section")} className="mt-10">
        <VideoGrid
          videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
          hoverPreview={settings.homeHoverPreview}
          empty={
            <div className="rounded-2xl border px-6 py-12 sm:px-10">
              <p className="text-lg font-semibold">{emptyTitle}</p>
              <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{emptyBody}</p>
            </div>
          }
        />
        <PaginationNav page={page} hasNext={hasNext} hrefFor={(next) => videoSearchHref(ROUTES.explore, search, next)} />
      </section>
    </main>
  );
}
