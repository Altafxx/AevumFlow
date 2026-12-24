"use client"
import { ROUTES } from "@/lib/routes"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { acceptWorkspaceInvite } from "@/app/action/workspace-invites"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/components/i18n-provider"

/** Renders the accept-invite button on `/invite/[token]` that calls `acceptWorkspaceInvite` and redirects to `/folders`. */
export function AcceptInviteButton({ token, label }: { token: string; label: string }) {
    const { t } = useI18n()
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
            toast.success(t("auth.invite.joined", { workspace: result.workspaceName }))
            router.push(ROUTES.folders)
            router.refresh()
        } catch {
            toast.error(t("auth.invite.acceptFailed"))
        } finally {
            setBusy(false)
        }
    }

    return (
        <Button type="button" onClick={() => void accept()} disabled={busy}>
            {busy ? t("auth.invite.joining") : label}
        </Button>
    )
}
