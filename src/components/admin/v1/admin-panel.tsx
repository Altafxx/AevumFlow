import { ROUTES, type AdminTab } from "@/lib/routes"
import Link from "next/link"
import { BarChart3 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AdminTabs } from "./admin-tabs"
import { FolderVisibility } from "@/lib/folder-visibility"
import { VideoVisibility } from "@/lib/video-visibility"
import { FoldersTableV1 } from "./folders-table"
import type { AdminDirectory } from "./types"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import { BannedUsersTableV1 } from "./banned-users-table"
import { UsersTableV1 } from "./users-table"
import { VideosTableV1 } from "./videos-table"
import { TrashTableV1 } from "./trash-table"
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
    queue,
    initialTab = "videos",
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
    queue: VideoQueueJob[]
    initialTab?: AdminTab
}) {
    const { t, locale } = await getServerTranslations()
    const canManage = isSuperAdminRole(actorRole)
    const activeVideos = directory.videos.filter((video) => !video.trashedAt)
    const trashedVideos = directory.videos.filter((video) => Boolean(video.trashedAt))
    const publicVideos = activeVideos.filter((video) => video.visibility === VideoVisibility.PUBLIC).length
    const notReady = activeVideos.filter((video) => !video.isProcessing && !video.isReady).length
    const foldersWith = (visibility: FolderVisibility) => directory.folders.filter((folder) => folder.visibility === visibility).length
    const folderParts = [
        [foldersWith(FolderVisibility.WORKSPACE), "admin.totals.foldersWorkspace"],
        [foldersWith(FolderVisibility.INVITATION), "admin.totals.foldersInvitation"],
        [foldersWith(FolderVisibility.PRIVATE), "admin.totals.foldersPrivate"],
    ] as const
    const folderDetail = directory.folders.length === 0
        ? t("admin.totals.noneYet")
        : `${folderParts.filter(([count]) => count > 0).map(([count, key]) => t(key, { count })).join(", ")}.`
    const unverified = directory.users.filter((user) => !user.emailVerified).length
    const bannedUsers = directory.users.filter((user) => Boolean(user.bannedAt))

    const userDetailParts = [
        unverified > 0 ? t("admin.totals.unverified", { count: unverified }) : t("admin.totals.allVerified"),
        bannedUsers.length > 0 ? t("admin.totals.banned", { count: bannedUsers.length }) : null,
    ].filter(Boolean)

    const videoDetailParts = [
        t("admin.totals.public", { count: publicVideos }),
        notReady > 0 ? t("admin.totals.notReady", { count: notReady }) : null,
        trashedVideos.length > 0 ? t("admin.totals.inTrash", { count: trashedVideos.length }) : null,
    ].filter(Boolean)

    const totals = [
        {
            label: t("admin.totals.videos"),
            value: activeVideos.length.toLocaleString(locale),
            detail: `${videoDetailParts.join(", ")}.`,
        },
        {
            label: t("admin.totals.folders"),
            value: directory.folders.length.toLocaleString(locale),
            detail: folderDetail,
        },
        {
            label: t("admin.totals.users"),
            value: directory.users.length.toLocaleString(locale),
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
                            <Badge variant="secondary">{activeVideos.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="folders" className="gap-2">
                            {t("admin.tab.folders")}
                            <Badge variant="secondary">{directory.folders.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="users" className="gap-2">
                            {t("admin.tab.users")}
                            <Badge variant="secondary">{directory.users.length}</Badge>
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
                            <Badge variant="secondary">{trashedVideos.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="settings">{t("admin.tab.settings")}</TabsTrigger>
                    </TabsList>

                    <TabsContent value="videos" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.videosManage")
                                : t("admin.section.videosView")}
                        >
                            <VideosTableV1 videos={activeVideos} canManage={canManage} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="folders" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.foldersManage")
                                : t("admin.section.foldersView")}
                        >
                            <FoldersTableV1 folders={directory.folders} canManage={canManage} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="users" className="mt-6">
                        <TableSection
                            description={canManage
                                ? t("admin.section.usersManage")
                                : t("admin.section.usersView")}
                        >
                            <UsersTableV1 users={directory.users} actorRole={actorRole} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="banned" className="mt-6">
                        <TableSection
                            description={t("admin.section.banned")}
                        >
                            <BannedUsersTableV1 users={bannedUsers} actorRole={actorRole} />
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
                            <TrashTableV1 videos={trashedVideos} canManage={canManage} />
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
