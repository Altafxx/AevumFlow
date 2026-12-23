"use client"
import { ROUTES } from "@/lib/routes"

import { useSession } from "next-auth/react"
import { Button } from "./ui/button"
import { signOut } from "next-auth/react"
import Link from "next/link"
import { LogOut, LogIn, UserPlus, User, KeyRound, Settings, BarChart3, FolderIcon, Shield, type LucideIcon } from "lucide-react"
import { UserAvatar } from "./user-avatar"
import { hasOwnStatistics, isStaffRole } from "@/lib/permission-map"
import { workspaceRoleHas, type WorkspaceRole } from "@/lib/workspace-roles"
import { useMenu } from "@/hooks/use-menu"

function SignedOutActions() {
  return (
    <div className="flex items-center gap-1">
      <Button asChild variant="ghost" size="sm">
        <Link href={ROUTES.login}>
          <LogIn size={18} aria-hidden />
          <span className="sr-only sm:not-sr-only sm:ml-2">Sign in</span>
        </Link>
      </Button>
      <Button asChild size="sm">
        <Link href={ROUTES.register}>
          <UserPlus size={18} aria-hidden />
          <span className="sr-only sm:not-sr-only sm:ml-2">Sign up</span>
        </Link>
      </Button>
    </div>
  )
}

export function AuthStatus({
  workspaceRole = null,
  initialSignedIn = false,
}: {
  workspaceRole?: WorkspaceRole | null
  initialSignedIn?: boolean
}) {
  const { data: session, status } = useSession()
  const { open, close, toggle, rootRef, menuRef, triggerRef, onMenuKeyDown, onRootBlur } = useMenu()

  if (status === "loading") {
    return initialSignedIn ? (
      <div aria-hidden className="flex h-9 w-9 items-center justify-center">
        <span className="h-6 w-6 rounded-full bg-muted" />
      </div>
    ) : (
      <SignedOutActions />
    )
  }

  if (status !== "authenticated") return <SignedOutActions />

  const canOpenAdmin = isStaffRole(session.user?.role)
  const canOpenOwnStats = hasOwnStatistics(session.user?.role)
  const canOpenWorkspaceStats = workspaceRoleHas(workspaceRole, "STATISTICS_VIEW")

  const item = (href: string, Icon: LucideIcon, label: string) => (
    <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
      <Link href={href} role="menuitem" onClick={() => close()}>
        <Icon size={18} aria-hidden />
        <span className="ml-2">{label}</span>
      </Link>
    </Button>
  )
  const heading = (label: string) => (
    <div role="presentation" className="px-4 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">{label}</div>
  )
  const divider = <div role="separator" className="my-1 border-t" />

  return (
    <div className="relative" ref={rootRef} onBlur={onRootBlur}>
      <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu" ref={triggerRef} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        {session.user?.image ? (
          <UserAvatar
            name={session.user.name}
            username={session.user.username}
            image={session.user.image}
            size="sm"
          />
        ) : (
          <User size={18} aria-hidden />
        )}
      </Button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 mt-2 w-52 py-1.5 bg-background border rounded-md shadow-lg"
        >
          <div role="presentation" className="px-4 py-2 text-sm font-medium truncate">
            {session.user?.username ? `@${session.user.username}` : (session.user?.name || session.user?.email)}
          </div>

          {divider}
          {heading("Workspace")}
          {item(ROUTES.workspace, Settings, "Settings")}
          {item(ROUTES.folders, FolderIcon, "Folders")}
          {canOpenWorkspaceStats ? item(ROUTES.workspaceStatistics, BarChart3, "Statistics") : null}

          {canOpenAdmin ? (
            <>
              {divider}
              {heading("Admin")}
              {item(ROUTES.admin, Shield, "Admin")}
              {item(ROUTES.adminStatistics, BarChart3, "Statistics")}
            </>
          ) : null}

          {divider}
          {session.user?.username ? item(ROUTES.profile(session.user.username), User, "Profile") : null}
          {item(ROUTES.settings, Settings, "Settings")}
          {canOpenOwnStats ? item(ROUTES.statistics, BarChart3, "Statistics") : null}
          {item(ROUTES.apiKeys, KeyRound, "API keys")}
          <Button
            role="menuitem"
            variant="ghost"
            size="sm"
            className="w-full justify-start px-4"
            onClick={() => signOut({ callbackUrl: ROUTES.login })}
          >
            <LogOut size={18} aria-hidden />
            <span className="ml-2">Sign out</span>
          </Button>
        </div>
      )}
    </div>
  )
}
