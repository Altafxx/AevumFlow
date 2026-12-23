"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Upload, Compass, Home, BookOpen, Menu, type LucideIcon } from "lucide-react";
import { AuthStatus } from "@/components/auth-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { fetchWorkspaceNav } from "@/app/action/workspace";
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
    const pathname = usePathname()
    const [nav, setNav] = useState<WorkspaceNav>(initialNav)
    const signedIn = status === "authenticated" || (status === "loading" && initialSignedIn)
    const canUpload = signedIn && (nav?.canUpload ?? false)
    const { open: menuOpen, close: menuClose, toggle: menuToggle, rootRef: menuRootRef, menuRef: menuPanelRef, triggerRef: menuTriggerRef, onMenuKeyDown: onMenuKeyDown, onRootBlur: onMenuBlur } = useMenu()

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
        ...(signedIn ? [{ href: ROUTES.home, label: "Home", icon: Home }] : []),
        { href: ROUTES.explore, label: "Explore", icon: Compass },
        { href: ROUTES.docs, label: "Docs", icon: BookOpen },
    ]
    const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

    return (
        <nav aria-label="Main" className="border-b bg-background/50 backdrop-blur-xl sticky top-0 z-50">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 items-center justify-between gap-3">
                    <Link href={ROUTES.landing} className="shrink-0 text-lg font-bold inline-flex items-center gap-2 sm:text-xl">
                        <span aria-hidden className="w-1.5 h-1.5 bg-primary rounded-full translate-y-px" />
                        AevumFlow
                    </Link>

                    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                        {signedIn && nav && (
                            <WorkspaceSwitcher current={nav.current} workspaces={nav.workspaces} />
                        )}

                        <div className="hidden items-center gap-1 md:flex">
                            {links.map(({ href, label, icon: Icon }) => (
                                <Button key={href} asChild variant="ghost" size="sm">
                                    <Link href={href} aria-current={isCurrent(href) ? "page" : undefined} className="flex items-center gap-2">
                                        <Icon size={18} aria-hidden />
                                        {label}
                                    </Link>
                                </Button>
                            ))}
                            {canUpload && (
                                <Button asChild size="sm" className="ml-1">
                                    <Link href={ROUTES.upload} aria-current={isCurrent(ROUTES.upload) ? "page" : undefined} className="flex items-center gap-2">
                                        <Upload size={18} aria-hidden />
                                        Upload
                                    </Link>
                                </Button>
                            )}
                        </div>

                        <div className="relative md:hidden" ref={menuRootRef} onBlur={onMenuBlur}>
                            <Button variant="ghost" size="icon" aria-label="Menu" ref={menuTriggerRef} aria-haspopup="menu" aria-expanded={menuOpen} onClick={menuToggle}>
                                <Menu size={18} aria-hidden />
                            </Button>
                            {menuOpen && (
                                <div
                                    ref={menuPanelRef}
                                    role="menu"
                                    aria-label="Pages"
                                    onKeyDown={onMenuKeyDown}
                                    className="absolute right-0 mt-2 w-52 py-1.5 bg-background border rounded-md shadow-lg"
                                >
                                    {links.map(({ href, label, icon: Icon }) => (
                                        <Button key={href} asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                                            <Link
                                                href={href}
                                                role="menuitem"
                                                aria-current={isCurrent(href) ? "page" : undefined}
                                                onClick={() => menuClose()}
                                            >
                                                <Icon size={18} aria-hidden />
                                                <span className="ml-2">{label}</span>
                                            </Link>
                                        </Button>
                                    ))}
                                    {canUpload && (
                                        <>
                                            <div role="separator" className="my-1 border-t" />
                                            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                                                <Link href={ROUTES.upload} role="menuitem" onClick={() => menuClose()}>
                                                    <Upload size={18} aria-hidden />
                                                    <span className="ml-2">Upload</span>
                                                </Link>
                                            </Button>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1 border-l pl-1 sm:ml-1 sm:pl-2">
                            <ThemeToggle />
                            <AuthStatus workspaceRole={nav?.current.role ?? null} initialSignedIn={initialSignedIn} />
                        </div>
                    </div>
                </div>
            </div>
        </nav>
    );
}
