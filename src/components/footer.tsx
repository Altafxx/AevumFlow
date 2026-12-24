import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { version } from "../../package.json";

const REPO_URL = "https://github.com/Altafxx/aevumflow";

const groups: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
    {
        title: "Product",
        links: [
            { label: "Explore", href: ROUTES.explore },
            { label: "Docs", href: ROUTES.docs },
        ],
    },
    {
        title: "Guides",
        links: [
            { label: "User guide", href: `${ROUTES.docs}/user` },
            { label: "Admin guide", href: `${ROUTES.docs}/admin` },
            { label: "Developer guide", href: `${ROUTES.docs}/developer` },
        ],
    },
    {
        title: "Project",
        links: [
            { label: "Source code", href: REPO_URL, external: true },
            { label: "Report an issue", href: `${REPO_URL}/issues`, external: true },
        ],
    },
];

/** Renders the site footer with product, documentation, and repository links plus the current app version. */
export default function Footer() {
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
                            Upload, encode, and share videos from your own server.
                        </p>
                    </div>

                    {groups.map((group) => (
                        <nav key={group.title} aria-label={group.title}>
                            <h2 className="text-sm font-medium text-muted-foreground">{group.title}</h2>
                            <ul className="mt-3 space-y-2">
                                {group.links.map((link) => (
                                    <li key={link.href}>
                                        <Link
                                            href={link.href}
                                            {...(link.external ? { target: "_blank", rel: "noreferrer" } : {})}
                                            className="rounded-sm text-sm text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            {link.label}
                                            {link.external ? <span className="sr-only"> (opens in a new tab)</span> : null}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t py-5 text-xs text-muted-foreground">
                    <p>© {new Date().getFullYear()} AevumFlow</p>
                    <p>Version {version}</p>
                </div>
            </div>
        </footer>
    );
}
