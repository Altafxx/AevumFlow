import { ROUTES, type AdminTab } from "@/lib/routes"
import Link from "next/link"
import { BarChart3 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { VideoSearchBar } from "@/components/video-search-bar"
import { AuditTimeline } from "@/components/audit-timeline"
import { fetchAdminAuditLogs, type AuditLogPage } from "@/app/action/audit-reads"
import { AUDIT_LOG_RETENTION_DAYS } from "@/lib/audit-retention"
import { AdminTabs } from "./admin-tabs"
import type { AdminDirectory } from "./types"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import { BannedUsersTableV1 } from "./banned-users-table"
import { PagedAdminTable } from "./paged-admin-table"
import { NowEncoding, QueueLive, QueuePanel, QueueTabBadge } from "./queue-panel"
import { TableSection } from "./resource-table"
import { SiteSettingsForm } from "./settings-form"
import { SmtpSettingsForm } from "./smtp-form"
import { TotalsStrip } from "./totals-strip"
import type { VideoQueueJob } from "./types"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import type { SmtpAdminView } from "@/lib/smtp"
import { getServerTranslations } from "@/lib/i18n/server"

/** Renders the staff-only `/admin` panel with live encoding status, summary totals, and deep-linkable tabs for Videos, Folders, Users, Queue, Trash, and Settings. */
export async function AdminPanelV1({
    directory,
    actorRole,
    requireEmailVerification,
    requireApiKeyForPublic,
    requireEmailChangeCode,
    requirePasswordChangeCode,
    homeHoverPreview,
    encodeWorkerConcurrency,
    thumbnailWorkerConcurrency,
    maxUploadSizeMb,
    smtp,
    mailAvailable = false,
    queue,
    auditLogs,
    initialTab = "videos",
    videoSearch = "",
}: {
    directory: AdminDirectory
    actorRole: Role
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency: number
    thumbnailWorkerConcurrency: number
    maxUploadSizeMb: number
    smtp: SmtpAdminView
    /** Whether SMTP is on and configured, so ban and unban dialogs can offer to email the user. */
    mailAvailable?: boolean
    queue: VideoQueueJob[]
    auditLogs: AuditLogPage
    initialTab?: AdminTab
    /** Videos tab search as a query string, already applied to `directory.videos` and `counts.videosMatching`. */
    videoSearch?: string
}) {
    const { t, locale } = await getServerTranslations()
    const canManage = isSuperAdminRole(actorRole)
    const { counts, bannedUsers } = directory
    const folderParts = [
        [counts.foldersWorkspace, "admin.totals.foldersWorkspace"],
        [counts.foldersInvitation, "admin.totals.foldersInvitation"],
        [counts.foldersPrivate, "admin.totals.foldersPrivate"],
    ] as const
    const folderDetail = counts.folders === 0
        ? t("admin.totals.noneYet")
        : `${folderParts.filter(([count]) => count > 0).map(([count, key]) => t(key, { count })).join(", ")}.`
    const userDetailParts = [
        counts.unverifiedUsers > 0 ? t("admin.totals.unverified", { count: counts.unverifiedUsers }) : t("admin.totals.allVerified"),
        bannedUsers.length > 0 ? t("admin.totals.banned", { count: bannedUsers.length }) : null,
    ].filter(Boolean)

    const videoDetailParts = [
        t("admin.totals.public", { count: counts.publicVideos }),
        counts.notReady > 0 ? t("admin.totals.notReady", { count: counts.notReady }) : null,
        counts.trashed > 0 ? t("admin.totals.inTrash", { count: counts.trashed }) : null,
    ].filter(Boolean)

    const totals = [
        {
            label: t("admin.totals.videos"),
            value: counts.videos.toLocaleString(locale),
            detail: `${videoDetailParts.join(", ")}.`,
        },
        {
            label: t("admin.totals.folders"),
            value: counts.folders.toLocaleString(locale),
            detail: folderDetail,
        },
        {
            label: t("admin.totals.users"),
            value: counts.users.toLocaleString(locale),
            detail: `${userDetailParts.join(", ")}.`,
        },
    ]

    return (
        <main className="relative isolate mx-auto flex w-full max-w-7xl flex-col gap-10 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("admin.title")}</h1>
                    <p className="mt-2 max-w-[65ch] text-muted-foreground">
                        {t("admin.subtitle")}
                    </p>
                </div>
                <Button variant="outline" asChild className="w-fit">
                    <Link href={ROUTES.adminStatistics}>
                        <BarChart3 />
                        {t("admin.statistics")}
                    </Link>
                </Button>
            </header>

            <QueueLive initial={queue}>
                <NowEncoding />

                <TotalsStrip totals={totals} />

                <AdminTabs initialTab={initialTab}>
                    <TabsList className="h-auto flex-wrap justify-start">
                        <TabsTrigger value="videos" className="gap-2">
                            {t("admin.tab.videos")}
                            <Badge variant="secondary">{counts.videos}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="folders" className="gap-2">
                            {t("admin.tab.folders")}
                            <Badge variant="secondary">{counts.folders}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="users" className="gap-2">
                            {t("admin.tab.users")}
                            <Badge variant="secondary">{counts.users}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="banned" className="gap-2">
                            {t("admin.tab.banned")}
                            <Badge variant={bannedUsers.length > 0 ? "destructive" : "secondary"}>{bannedUsers.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="queue" className="gap-2">
                            {t("admin.tab.queue")}
                            <QueueTabBadge />
                        </TabsTrigger>
                        <TabsTrigger value="trash" className="gap-2">
                            {t("admin.tab.trash")}
                            <Badge variant="secondary">{counts.trashed}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="audit">{t("admin.tabs.audit")}</TabsTrigger>
                        <TabsTrigger value="settings">{t("admin.tab.settings")}</TabsTrigger>
                    </TabsList>

                    <TabsContent value="videos" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.videosManage")
                                : t("admin.section.videosView")}
                        >
                            <VideoSearchBar admin className="mb-4" />
                            <PagedAdminTable
                                kind="videos"
                                initialRows={directory.videos}
                                total={counts.videosMatching}
                                canManage={canManage}
                                actorRole={actorRole}
                                searchQuery={videoSearch}
                            />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="folders" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.foldersManage")
                                : t("admin.section.foldersView")}
                        >
                            <PagedAdminTable kind="folders" initialRows={directory.folders} total={counts.folders} canManage={canManage} actorRole={actorRole} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="users" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.usersManage")
                                : t("admin.section.usersView")}
                        >
                            <PagedAdminTable kind="users" initialRows={directory.users} total={counts.users} canManage={canManage} actorRole={actorRole} mailAvailable={mailAvailable} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="banned" className="mt-6">
                        <TableSection
                            description={t("admin.section.banned")}
                        >
                            <BannedUsersTableV1 users={bannedUsers} actorRole={actorRole} mailAvailable={mailAvailable} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="queue" className="mt-6">
                        <QueuePanel />
                    </TabsContent>

                    <TabsContent value="trash" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.trashManage")
                                : t("admin.section.trashView")}
                        >
                            <PagedAdminTable kind="trash" initialRows={directory.trashed} total={counts.trashed} canManage={canManage} actorRole={actorRole} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="audit" className="mt-6">
                        <TableSection description={t("audit.subtitle", { days: AUDIT_LOG_RETENTION_DAYS })}>
                            <AuditTimeline initialPage={auditLogs} loadMore={fetchAdminAuditLogs} view="admin" />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="settings" className="mt-6" forceMount>
                        <SiteSettingsForm
                            requireEmailVerification={requireEmailVerification}
                            requireApiKeyForPublic={requireApiKeyForPublic}
                            requireEmailChangeCode={requireEmailChangeCode}
                            requirePasswordChangeCode={requirePasswordChangeCode}
                            homeHoverPreview={homeHoverPreview}
                            encodeWorkerConcurrency={encodeWorkerConcurrency}
                            thumbnailWorkerConcurrency={thumbnailWorkerConcurrency}
                            maxUploadSizeMb={maxUploadSizeMb}
                            smtpEnabled={smtp.enabled}
                        />
                        {canManage ? (
                            <SmtpSettingsForm {...smtp} />
                        ) : (
                            <p className="mt-10 text-sm text-muted-foreground">{t("admin.smtp.superAdminOnly")}</p>
                        )}
                    </TabsContent>
                </AdminTabs>
            </QueueLive>
        </main>
    )
}
