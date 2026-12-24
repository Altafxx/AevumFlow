"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { useState } from "react"
import { Check, ChevronsUpDown, Loader2, Settings2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { switchWorkspace } from "@/app/action/workspace"
import { formatWorkspaceRole, type WorkspaceRole } from "@/lib/workspace-roles"
import { useMenu } from "@/hooks/use-menu"

export const WORKSPACE_CHANGED_EVENT = "aevumflow:workspace-changed"

export type WorkspaceNavItem = {
    id: string
    name: string
    role: WorkspaceRole
}

/** Renders the header workspace dropdown menu, switching the active workspace cookie via `switchWorkspace` and reloading the page. */
export function WorkspaceSwitcher({ current, workspaces }: { current: WorkspaceNavItem; workspaces: WorkspaceNavItem[] }) {
    const { open, close, toggle, rootRef, menuRef, triggerRef, onMenuKeyDown, onRootBlur } = useMenu()
    const [pending, setPending] = useState<string | null>(null)

    const choose = async (workspaceId: string) => {
        if (workspaceId === current.id) {
            close(true)
            return
        }
        setPending(workspaceId)
        const result = await switchWorkspace(workspaceId)
        if ("error" in result) {
            setPending(null)
            toast.error(result.error)
            return
        }
        window.location.reload()
    }

    return (
        <div className="relative min-w-0" ref={rootRef} onBlur={onRootBlur}>
            <Button
                variant="ghost"
                size="sm"
                className="w-full max-w-36 gap-1.5 px-2 font-medium sm:max-w-60"
                aria-label={`Workspace: ${current.name}`}
                ref={triggerRef} aria-haspopup="menu" aria-expanded={open} onClick={toggle}
            >
                <span className="truncate">{current.name}</span>
                <ChevronsUpDown size={14} className="shrink-0 text-muted-foreground" />
            </Button>

            {open && (
                <div
                    ref={menuRef}
                    role="menu"
                    aria-label="Workspaces"
                    onKeyDown={onMenuKeyDown}
                    className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-2rem)] py-2 bg-background border rounded-md shadow-lg"
                >
                    <div className="px-4 pb-2 text-xs font-medium text-muted-foreground">Workspaces</div>
                    {workspaces.map((workspace) => (
                        <button
                            key={workspace.id}
                            type="button"
                            role="menuitem"
                            disabled={pending != null}
                            onClick={() => choose(workspace.id)}
                            className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-accent disabled:opacity-60"
                        >
                            <span className="flex-1 truncate">{workspace.name}</span>
                            <span className="text-xs text-muted-foreground">{formatWorkspaceRole(workspace.role)}</span>
                            {pending === workspace.id ? (
                                <Loader2 size={14} className="animate-spin" />
                            ) : workspace.id === current.id ? (
                                <Check size={14} aria-label="Current workspace" />
                            ) : (
                                <span className="w-3.5" />
                            )}
                        </button>
                    ))}
                    <div className="mt-2 border-t pt-2">
                        <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                            <Link href={ROUTES.workspace} role="menuitem" onClick={() => close()}>
                                <Settings2 size={16} aria-hidden />
                                <span className="ml-2">Manage workspace</span>
                            </Link>
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
