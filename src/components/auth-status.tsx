"use client"
import { ROUTES } from "@/lib/routes"

import { useSession } from "next-auth/react"
import { Button } from "./ui/button"
import { signOut } from "next-auth/react"
import Link from "next/link"
import { LogOut, LogIn, UserPlus, User, Loader2, KeyRound, Settings, BarChart3, FolderIcon, Shield } from "lucide-react"
import { UserAvatar } from "./user-avatar"
import { hasOwnStatistics, isStaffRole } from "@/lib/permission-map"
import { workspaceRoleHas, type WorkspaceRole } from "@/lib/workspace-roles"
import { useState, useRef, useEffect } from "react"

export function AuthStatus({ workspaceRole = null }: { workspaceRole?: WorkspaceRole | null }) {
  const { data: session, status } = useSession()
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  if (status === "loading") {
    return (
      <div className="flex items-center justify-center w-9 h-9">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (status === "authenticated") {
    const canOpenAdmin = isStaffRole(session.user?.role)
    const canOpenOwnStats = hasOwnStatistics(session.user?.role)
    const canOpenWorkspaceStats = workspaceRoleHas(workspaceRole, "STATISTICS_VIEW")

    return (
      <div className="relative" ref={menuRef}>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label="Account menu"
          onClick={() => setIsOpen(!isOpen)}
        >
          {session.user?.image ? (
            <UserAvatar
              name={session.user.name}
              username={session.user.username}
              image={session.user.image}
              size="sm"
            />
          ) : (
            <User size={18} />
          )}
        </Button>

        {isOpen && (
          <div className="absolute right-0 mt-2 w-52 py-1.5 bg-background border rounded-md shadow-lg">
            <div className="px-4 py-2 text-sm font-medium truncate">
              {session.user?.username ? `@${session.user.username}` : (session.user?.name || session.user?.email)}
            </div>

            <div className="my-1 border-t" />
            <div className="px-4 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">
              Workspace
            </div>
            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
              <Link href={ROUTES.workspace} onClick={() => setIsOpen(false)}>
                <Settings size={18} />
                <span className="ml-2">Settings</span>
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
              <Link href={ROUTES.folders} onClick={() => setIsOpen(false)}>
                <FolderIcon size={18} />
                <span className="ml-2">Folders</span>
              </Link>
            </Button>
            {canOpenWorkspaceStats ? (
              <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                <Link href={ROUTES.workspaceStatistics} onClick={() => setIsOpen(false)}>
                  <BarChart3 size={18} />
                  <span className="ml-2">Statistics</span>
                </Link>
              </Button>
            ) : null}

            {canOpenAdmin ? (
              <>
                <div className="my-1 border-t" />
                <div className="px-4 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">
                  Admin
                </div>
                <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                  <Link href={ROUTES.admin} onClick={() => setIsOpen(false)}>
                    <Shield size={18} />
                    <span className="ml-2">Admin</span>
                  </Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                  <Link href={ROUTES.adminStatistics} onClick={() => setIsOpen(false)}>
                    <BarChart3 size={18} />
                    <span className="ml-2">Statistics</span>
                  </Link>
                </Button>
              </>
            ) : null}

            <div className="my-1 border-t" />
            {session.user?.username ? (
              <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                <Link href={ROUTES.profile(session.user.username)} onClick={() => setIsOpen(false)}>
                  <User size={18} />
                  <span className="ml-2">Profile</span>
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
              <Link href={ROUTES.settings} onClick={() => setIsOpen(false)}>
                <Settings size={18} />
                <span className="ml-2">Settings</span>
              </Link>
            </Button>
            {canOpenOwnStats ? (
              <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                <Link href={ROUTES.statistics} onClick={() => setIsOpen(false)}>
                  <BarChart3 size={18} />
                  <span className="ml-2">Statistics</span>
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
              <Link href={ROUTES.apiKeys} onClick={() => setIsOpen(false)}>
                <KeyRound size={18} />
                <span className="ml-2">API keys</span>
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start px-4"
              onClick={() => signOut({ callbackUrl: ROUTES.login })}
            >
              <LogOut size={18} />
              <span className="ml-2">Sign out</span>
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="ghost" size="sm">
        <Link href={ROUTES.login}>
          <LogIn size={18} />
          <span className="hidden sm:inline ml-2">Sign in</span>
        </Link>
      </Button>
      <Button asChild size="sm">
        <Link href={ROUTES.register}>
          <UserPlus size={18} />
          <span className="hidden sm:inline ml-2">Sign up</span>
        </Link>
      </Button>
    </div>
  )
}
