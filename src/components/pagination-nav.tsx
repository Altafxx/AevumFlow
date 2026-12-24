import Link from "next/link"
import { getServerTranslations } from "@/lib/i18n/server"

/** Previous and next links for a server-paginated list; `hrefFor` builds the URL for a page so other query parameters can be kept. */
export async function PaginationNav({ page, hasNext, hrefFor }: { page: number; hasNext: boolean; hrefFor: (page: number) => string }) {
    if (page === 1 && !hasNext) return null
    const { t } = await getServerTranslations()
    const linkClass = "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors hover:border-foreground/30 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    return (
        <nav aria-label={t("pagination.label")} className="mt-12 flex items-center justify-between gap-4">
            {page > 1 ? (
                <Link href={hrefFor(page - 1)} rel="prev" className={linkClass}>{t("pagination.previous")}</Link>
            ) : <span />}
            <span className="text-sm tabular-nums text-muted-foreground">{t("pagination.page", { page })}</span>
            {hasNext ? (
                <Link href={hrefFor(page + 1)} rel="next" className={linkClass}>{t("pagination.next")}</Link>
            ) : <span />}
        </nav>
    )
}
