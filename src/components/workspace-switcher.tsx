"use client"
import { ROUTES } from "@/lib/routes"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { Check, ChevronsUpDown, Loader2, Settings2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { switchWorkspace } from "@/app/action/workspace"
import { formatWorkspaceRole, type WorkspaceRole } from "@/lib/workspace-roles"

export const WORKSPACE_CHANGED_EVENT = "aevumflow:workspace-changed"

export type WorkspaceNavItem = {
    id: string
    name: string
    role: WorkspaceRole
}

export function WorkspaceSwitcher({ current, workspaces }: { current: WorkspaceNavItem; workspaces: WorkspaceNavItem[] }) {
    const [isOpen, setIsOpen] = useState(false)
    const [pending, setPending] = useState<string | null>(null)
    const menuRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false)
            }
        }
        document.addEventListener("mousedown", handleClickOutside)
        return () => document.removeEventListener("mousedown", handleClickOutside)
    }, [])

    const choose = async (workspaceId: string) => {
        if (workspaceId === current.id) {
            setIsOpen(false)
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
        <div className="relative" ref={menuRef}>
            <Button
                variant="outline"
                size="sm"
                className="max-w-44 gap-2"
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-label={`Workspace: ${current.name}`}
                onClick={() => setIsOpen(!isOpen)}
            >
                <span className="truncate">{current.name}</span>
                <ChevronsUpDown size={14} className="shrink-0 text-muted-foreground" />
            </Button>

            {isOpen && (
                <div role="menu" className="absolute right-0 mt-2 w-64 py-2 bg-background border rounded-md shadow-lg">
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
                                <Check size={14} />
                            ) : (
                                <span className="w-3.5" />
                            )}
                        </button>
                    ))}
                    <div className="mt-2 border-t pt-2">
                        <Button asChild variant="ghost" size="sm" className="w-full justify-start px-4">
                            <Link href={ROUTES.workspace} onClick={() => setIsOpen(false)}>
                                <Settings2 size={16} />
                                <span className="ml-2">Manage workspace</span>
                            </Link>
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
