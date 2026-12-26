import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { getServerTranslations } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/messages";
import { version } from "../../package.json";

const REPO_URL = "https://github.com/Altafxx/aevumflow";

const groups: { title: TranslationKey; links: { label: TranslationKey; href: string; external?: boolean }[] }[] = [
    {
        title: "footer.product",
        links: [
            { label: "nav.explore", href: ROUTES.explore },
            { label: "nav.docs", href: ROUTES.docs },
        ],
    },
    {
        title: "footer.guides",
        links: [
            { label: "footer.userGuide", href: `${ROUTES.docs}/user` },
            { label: "footer.cookies", href: `${ROUTES.docs}/user#cookies` },
            { label: "footer.adminGuide", href: `${ROUTES.docs}/admin` },
            { label: "footer.developerGuide", href: `${ROUTES.docs}/developer` },
        ],
    },
    {
        title: "footer.project",
        links: [
            { label: "footer.sourceCode", href: REPO_URL, external: true },
            { label: "footer.reportIssue", href: `${REPO_URL}/issues`, external: true },
        ],
    },
];

/** Renders the site footer with product, documentation, and repository links plus the current app version. */
export default async function Footer() {
    const { t } = await getServerTranslations();
    return (
        <footer className="border-t bg-background/80 backdrop-blur-xl">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-2 gap-x-6 gap-y-8 py-10 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
                    <div className="col-span-2 max-w-xs sm:col-span-3 lg:col-span-1">
                        <Link
                            href={ROUTES.landing}
                            className="inline-flex items-center gap-2 rounded-md font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span aria-hidden className="h-1.5 w-1.5 translate-y-px rounded-full bg-primary" />
                            AevumFlow
                        </Link>
                        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                            {t("footer.tagline")}
                        </p>
                    </div>

                    {groups.map((group) => (
                        <nav key={group.title} aria-label={t(group.title)}>
                            <h2 className="text-sm font-medium text-muted-foreground">{t(group.title)}</h2>
                            <ul className="mt-3 space-y-2">
                                {group.links.map((link) => (
                                    <li key={link.href}>
                                        <Link
                                            href={link.href}
                                            {...(link.external ? { target: "_blank", rel: "noreferrer" } : {})}
                                            className="rounded-sm text-sm text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            {t(link.label)}
                                            {link.external ? <span className="sr-only"> {t("footer.newTab")}</span> : null}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t py-5 text-xs text-muted-foreground">
                    <p>© {new Date().getFullYear()} AevumFlow</p>
                    <p>{t("footer.version", { version })}</p>
                </div>
            </div>
        </footer>
    );
}
