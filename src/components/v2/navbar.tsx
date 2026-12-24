"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Upload, Compass, Home, BookOpen, Menu, type LucideIcon } from "lucide-react";
import { AuthStatus } from "@/components/auth-status";
import { useI18n } from "@/components/i18n-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { fetchWorkspaceNav } from "@/app/action/workspace-settings";
import { WORKSPACE_CHANGED_EVENT, WorkspaceSwitcher } from "@/components/workspace-switcher";
import { useMenu } from "@/hooks/use-menu";

export type WorkspaceNav = Awaited<ReturnType<typeof fetchWorkspaceNav>>

type NavLink = { href: string; label: string; icon: LucideIcon }

/** V2 of `src/components/navbar.tsx`. The original navbar is unchanged. */
export default function NavbarV2({
    initialSignedIn = false,
    initialNav = null,
}: {
    initialSignedIn?: boolean
    initialNav?: WorkspaceNav
}) {
    const { status } = useSession()
    const { t } = useI18n()
    const pathname = usePathname()
    const [nav, setNav] = useState<WorkspaceNav>(initialNav)
    const signedIn = status === "authenticated" || (status === "loading" && initialSignedIn)
    const canUpload = signedIn && (nav?.canUpload ?? false)
    const {
        open: menuOpen,
        close: menuClose,
        toggle: menuToggle,
        rootRef: menuRootRef,
        menuRef: menuPanelRef,
        triggerRef: menuTriggerRef,
        onMenuKeyDown,
        onRootBlur: onMenuBlur,
    } = useMenu()

    useEffect(() => {
        if (status !== "authenticated") return
        let cancelled = false
        const load = () => {
            fetchWorkspaceNav()
                .then((result) => {
                    if (!cancelled) setNav(result)
                })
                .catch(() => undefined)
        }
        if (!initialNav) load()
        window.addEventListener(WORKSPACE_CHANGED_EVENT, load)
        return () => {
            cancelled = true
            window.removeEventListener(WORKSPACE_CHANGED_EVENT, load)
        }
    }, [status, initialNav])

    const links: NavLink[] = [
        ...(signedIn ? [{ href: ROUTES.home, label: t("nav.home"), icon: Home }] : []),
        { href: ROUTES.explore, label: t("nav.explore"), icon: Compass },
        { href: ROUTES.docs, label: t("nav.docs"), icon: BookOpen },
    ]
    const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

    return (
        <nav aria-label={t("nav.main")} className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur-xl">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex h-14 items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-1">
                        <Link
                            href={ROUTES.landing}
                            className="inline-flex shrink-0 items-center gap-2 rounded-md text-lg font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span aria-hidden className="h-1.5 w-1.5 translate-y-px rounded-full bg-primary" />
                            AevumFlow
                        </Link>
                        {signedIn && nav && (
                            <>
                                <span aria-hidden className="ml-2 mr-0.5 select-none text-lg font-light text-muted-foreground/50">/</span>
                                <WorkspaceSwitcher current={nav.current} workspaces={nav.workspaces} />
                            </>
                        )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                        <ul className="hidden h-14 items-stretch md:flex">
                            {links.map(({ href, label }) => {
                                const current = isCurrent(href)
                                return (
                                    <li key={href} className="relative flex">
                                        <Link
                                            href={href}
                                            aria-current={current ? "page" : undefined}
                                            className={`flex items-center px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                                                current ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            {label}
                                        </Link>
                                        {current ? (
                                            <span aria-hidden className="pointer-events-none absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-foreground" />
                                        ) : null}
                                    </li>
                                )
                            })}
                        </ul>

                        {canUpload && (
                            <Button asChild size="sm" className="hidden md:inline-flex">
                                <Link href={ROUTES.upload} aria-current={isCurrent(ROUTES.upload) ? "page" : undefined} className="flex items-center gap-2">
                                    <Upload size={16} aria-hidden />
                                    {t("nav.upload")}
                                </Link>
                            </Button>
                        )}

                        <div className="relative md:hidden" ref={menuRootRef} onBlur={onMenuBlur}>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={t("nav.menu")}
                                ref={menuTriggerRef}
                                aria-haspopup="menu"
                                aria-expanded={menuOpen}
                                onClick={menuToggle}
                            >
                                <Menu size={18} aria-hidden />
                            </Button>
                            {menuOpen && (
                                <div
                                    ref={menuPanelRef}
                                    role="menu"
                                    aria-label={t("nav.pages")}
                                    onKeyDown={onMenuKeyDown}
                                    className="absolute right-0 mt-2 w-52 rounded-md border bg-background py-1.5 shadow-lg"
                                >
                                    {links.map(({ href, label, icon: Icon }) => {
                                        const current = isCurrent(href)
                                        return (
                                            <Button key={href} asChild variant="ghost" size="sm" className={`w-full justify-start px-4 ${current ? "bg-accent" : ""}`}>
                                                <Link href={href} role="menuitem" aria-current={current ? "page" : undefined} onClick={() => menuClose()}>
                                                    <Icon size={18} aria-hidden />
                                                    <span className="ml-2">{label}</span>
                                                </Link>
                                            </Button>
                                        )
                                    })}
                                    {canUpload && (
                                        <>
                                            <div role="separator" className="my-1 border-t" />
                                            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                                                <Link href={ROUTES.upload} role="menuitem" onClick={() => menuClose()}>
                                                    <Upload size={18} aria-hidden />
                                                    <span className="ml-2">{t("nav.upload")}</span>
                                                </Link>
                                            </Button>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-1 border-l pl-2 sm:pl-3">
                            {signedIn ? null : <ThemeToggle />}
                            <AuthStatus workspaceRole={nav?.current.role ?? null} workspaceName={nav?.current.name ?? null} initialSignedIn={initialSignedIn} />
                        </div>
                    </div>
                </div>
            </div>
        </nav>
    );
}
