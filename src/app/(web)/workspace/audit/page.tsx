import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { fetchWorkspaceAuditLogs } from "@/app/action/audit-reads"
import { AuditTimeline } from "@/components/audit-timeline"
import { AUDIT_LOG_RETENTION_DAYS } from "@/lib/audit-retention"
import { getServerTranslations } from "@/lib/i18n/server"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

/** Builds the workspace audit page metadata with a title in the visitor's locale. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("audit.workspaceTitle") }
}

/** Workspace audit log for the current workspace's Owner and Admins; everyone else goes back to Workspace Settings. */
export default async function WorkspaceAuditPage() {
    const [{ t }, result] = await Promise.all([getServerTranslations(), fetchWorkspaceAuditLogs(0)])
    if ("error" in result) redirect(ROUTES.workspace)

    return (
        <main className="relative isolate mx-auto flex w-full max-w-3xl flex-col gap-8 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <header>
                <Link
                    href={ROUTES.workspace}
                    className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <ArrowLeft className="size-4" aria-hidden />
                    {t("workspace.settings.title")}
                </Link>
                <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{t("audit.workspaceTitle")}</h1>
                <p className="mt-2 text-muted-foreground">
                    {t("audit.workspaceSubtitle", { workspace: result.workspaceName, days: AUDIT_LOG_RETENTION_DAYS })}
                </p>
            </header>
            <AuditTimeline initialPage={result} loadMore={fetchWorkspaceAuditLogs} view="workspace" />
        </main>
    )
}
