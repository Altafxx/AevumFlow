"use client"
import { ROUTES } from "@/lib/routes"

import { useSession } from "next-auth/react"
import { Button } from "./ui/button"
import { signOut } from "next-auth/react"
import Link from "next/link"
import { LogOut, LogIn, UserPlus, UserCog, KeyRound, Settings, BarChart3, Film, FolderIcon, Shield, Trash2, type LucideIcon } from "lucide-react"
import { UserAvatar } from "./user-avatar"
import { hasOwnStatistics, isStaffRole } from "@/lib/permission-map"
import { workspaceRoleHas, type WorkspaceRole } from "@/lib/workspace-roles"
import { useMenu } from "@/hooks/use-menu"
import { ThemeSegment } from "./theme-toggle"
import { LanguageSegment } from "./language-switcher"
import { useI18n } from "./i18n-provider"

function SignedOutActions() {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-1.5">
      <LanguageSegment />
      <Button asChild variant="ghost" size="sm">
        <Link href={ROUTES.login}>
          <LogIn size={18} aria-hidden />
          <span className="sr-only sm:not-sr-only sm:ml-2">{t("nav.signIn")}</span>
        </Link>
      </Button>
      <Button asChild size="sm">
        <Link href={ROUTES.register}>
          <UserPlus size={18} aria-hidden />
          <span className="sr-only sm:not-sr-only sm:ml-2">{t("nav.signUp")}</span>
        </Link>
      </Button>
    </div>
  )
}

/** Renders the header account control: sign-in/sign-up links when logged out, or the profile dropdown menu with personal, workspace, and admin sections when signed in. */
export function AuthStatus({
  workspaceRole = null,
  workspaceName = null,
  initialSignedIn = false,
}: {
  workspaceRole?: WorkspaceRole | null
  workspaceName?: string | null
  initialSignedIn?: boolean
}) {
  const { data: session, status } = useSession()
  const { t } = useI18n()
  const { open, close, toggle, rootRef, menuRef, triggerRef, onMenuKeyDown, onRootBlur } = useMenu()

  if (status === "loading") {
    return initialSignedIn ? (
      <div aria-hidden className="flex h-9 w-9 items-center justify-center">
        <span className="h-7 w-7 rounded-full bg-muted ring-2 ring-[#F5A524]/50 ring-offset-2 ring-offset-background" />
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
  const identity = (
    <>
      <UserAvatar name={session.user?.name} username={session.user?.username} image={session.user?.image} size="md" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{session.user?.name || session.user?.username || session.user?.email}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {session.user?.username ? "View your profile" : session.user?.email}
        </span>
      </span>
    </>
  )

  return (
    <div className="relative" ref={rootRef} onBlur={onRootBlur}>
      <button
        type="button"
        aria-label="Account menu"
        ref={triggerRef}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className="flex h-9 w-9 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <UserAvatar
          name={session.user?.name}
          username={session.user?.username}
          image={session.user?.image}
          size="sm"
          className={`ring-2 ring-offset-2 ring-offset-background transition-shadow ${open ? "ring-[#F5A524]" : "ring-[#F5A524]/50 hover:ring-[#F5A524]"}`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 mt-2 w-64 py-1.5 bg-background border rounded-md shadow-lg"
        >
          {session.user?.username ? (
            <Link
              href={ROUTES.profile(session.user.username)}
              role="menuitem"
              onClick={() => close()}
              className="mx-1.5 mb-1 flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {identity}
            </Link>
          ) : (
            <div role="presentation" className="mx-1.5 mb-1 flex items-center gap-3 px-2.5 py-2">{identity}</div>
          )}
          {item(ROUTES.settings, UserCog, "Account settings")}
          {item(ROUTES.apiKeys, KeyRound, "API keys")}
          {canOpenOwnStats ? item(ROUTES.statistics, BarChart3, "Your statistics") : null}

          {divider}
          <div role="presentation" className="flex items-baseline justify-between gap-3 px-4 pt-1 pb-0.5 text-xs">
            <span className="shrink-0 font-medium text-muted-foreground">Workspace</span>
            {workspaceName ? <span className="truncate text-muted-foreground/70">{workspaceName}</span> : null}
          </div>
          {item(ROUTES.workspace, Settings, "Settings")}
          {item(ROUTES.workspaceContent, Film, "Videos & folders")}
          {item(ROUTES.folders, FolderIcon, "Folders")}
          {item(ROUTES.trash, Trash2, "Trash")}
          {canOpenWorkspaceStats ? item(ROUTES.workspaceStatistics, BarChart3, "Statistics") : null}

          {canOpenAdmin ? (
            <>
              {divider}
              {heading("Admin")}
              {item(ROUTES.admin, Shield, "Admin panel")}
              {item(ROUTES.adminStatistics, BarChart3, "Statistics")}
            </>
          ) : null}

          {divider}
          <div role="presentation" className="flex items-center justify-between px-4 py-1">
            <span className="text-sm text-muted-foreground">{t("menu.theme")}</span>
            <ThemeSegment />
          </div>
          <div role="presentation" className="flex items-center justify-between px-4 py-1">
            <span className="text-sm text-muted-foreground">{t("menu.language")}</span>
            <LanguageSegment />
          </div>
          <Button
            role="menuitem"
            variant="ghost"
            size="sm"
            className="w-full justify-start px-4"
            onClick={() => signOut({ callbackUrl: ROUTES.login })}
          >
            <LogOut size={18} aria-hidden />
            <span className="ml-2">{t("nav.signOut")}</span>
          </Button>
        </div>
      )}
    </div>
  )
}
