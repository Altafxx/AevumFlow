"use client"

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Upload, Compass, FolderIcon, Home, Shield, BarChart3 } from "lucide-react";
import { AuthStatus } from "@/components/auth-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { hasOwnStatistics, isStaffRole } from "@/lib/permission-map";
import { fetchWorkspaceNav } from "@/app/action/workspace";
import { WORKSPACE_CHANGED_EVENT, WorkspaceSwitcher } from "@/components/workspace-switcher";

type WorkspaceNav = Awaited<ReturnType<typeof fetchWorkspaceNav>>

/** V2 of `src/components/navbar.tsx`. The original navbar is unchanged. */
export default function NavbarV2() {
    const { data, status } = useSession()
    const pathname = usePathname()
    const [nav, setNav] = useState<WorkspaceNav>(null)
    const signedIn = status === "authenticated"
    const canUpload = signedIn && (nav?.canUpload ?? false)

    useEffect(() => {
        if (!signedIn) return
        let cancelled = false
        const load = () => {
            fetchWorkspaceNav()
                .then((result) => {
                    if (!cancelled) setNav(result)
                })
                .catch(() => undefined)
        }
        load()
        window.addEventListener(WORKSPACE_CHANGED_EVENT, load)
        return () => {
            cancelled = true
            window.removeEventListener(WORKSPACE_CHANGED_EVENT, load)
        }
    }, [signedIn, pathname])
    const canOpenAdmin = isStaffRole(data?.user?.role)
    const canOpenOwnStats = hasOwnStatistics(data?.user?.role) && !canOpenAdmin

    return (
        <nav className="border-b bg-background/50 backdrop-blur-xl sticky top-0 z-50">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 items-center justify-between">
                    <div className="flex items-center">
                        <Link href="/" className="text-xl font-bold inline-flex items-center gap-2">
                            <span className="w-1.5 h-1.5 bg-primary rounded-full translate-y-px" />
                            AevumFlow
                        </Link>
                    </div>

                    <div className="flex items-center gap-4">
                        {signedIn && nav && (
                            <WorkspaceSwitcher current={nav.current} workspaces={nav.workspaces} />
                        )}
                        {signedIn && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/home" className="flex items-center gap-2">
                                    <Home size={18} />
                                    <span className="hidden sm:inline">Home</span>
                                </Link>
                            </Button>
                        )}
                        <Button asChild variant="ghost" size="sm">
                            <Link href="/explore" className="flex items-center gap-2">
                                <Compass size={18} />
                                <span className="hidden sm:inline">Explore</span>
                            </Link>
                        </Button>
                        <Button asChild variant="ghost" size="sm">
                            <Link href="/folders" className="flex items-center gap-2">
                                <FolderIcon size={18} />
                                <span className="hidden sm:inline">Folders</span>
                            </Link>
                        </Button>
                        {canOpenAdmin && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/admin" className="flex items-center gap-2">
                                    <Shield size={18} />
                                    <span className="hidden sm:inline">Admin</span>
                                </Link>
                            </Button>
                        )}
                        {canOpenAdmin && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/admin/statistics" className="flex items-center gap-2">
                                    <BarChart3 size={18} />
                                    <span className="hidden sm:inline">Statistics</span>
                                </Link>
                            </Button>
                        )}
                        {canOpenOwnStats && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/statistics" className="flex items-center gap-2">
                                    <BarChart3 size={18} />
                                    <span className="hidden sm:inline">Statistics</span>
                                </Link>
                            </Button>
                        )}
                        {canUpload && (
                            <Button asChild size="sm">
                                <Link href="/upload" className="flex items-center gap-2">
                                    <Upload size={18} />
                                    <span className="hidden sm:inline">Upload</span>
                                </Link>
                            </Button>
                        )}
                        <div className="flex flex-row pl-4 border-l">
                            <ThemeToggle />
                            <AuthStatus />
                        </div>
                    </div>
                </div>
            </div>
        </nav>
    );
}
