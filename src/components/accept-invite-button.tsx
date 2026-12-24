"use client"
import { ROUTES } from "@/lib/routes"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { acceptWorkspaceInvite } from "@/app/action/workspace"
import { Button } from "@/components/ui/button"

/** Renders the accept-invite button on `/invite/[token]` that calls `acceptWorkspaceInvite` and redirects to `/folders`. */
export function AcceptInviteButton({ token, label }: { token: string; label: string }) {
    const router = useRouter()
    const [busy, setBusy] = useState(false)

    const accept = async () => {
        setBusy(true)
        try {
            const result = await acceptWorkspaceInvite(token)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            toast.success(`You joined ${result.workspaceName}`)
            router.push(ROUTES.folders)
            router.refresh()
        } catch {
            toast.error("Could not accept the invite")
        } finally {
            setBusy(false)
        }
    }

    return (
        <Button type="button" onClick={() => void accept()} disabled={busy}>
            {busy ? "Joining..." : label}
        </Button>
    )
}
