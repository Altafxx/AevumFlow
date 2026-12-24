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

/** Renders the staff-only `/admin` panel with live encoding status, summary totals, and deep-linkable tabs for Videos, Folders, Users, Queue, Trash, and Settings. */
export function AdminPanelV1({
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
    const canManage = isSuperAdminRole(actorRole)
    const activeVideos = directory.videos.filter((video) => !video.trashedAt)
    const trashedVideos = directory.videos.filter((video) => Boolean(video.trashedAt))
    const publicVideos = activeVideos.filter((video) => video.visibility === VideoVisibility.PUBLIC).length
    const notReady = activeVideos.filter((video) => !video.isProcessing && !video.isReady).length
    const foldersWith = (visibility: FolderVisibility) => directory.folders.filter((folder) => folder.visibility === visibility).length
    const folderParts = [
        [foldersWith(FolderVisibility.WORKSPACE), "workspace wide"],
        [foldersWith(FolderVisibility.INVITATION), "by invitation"],
        [foldersWith(FolderVisibility.PRIVATE), "private"],
    ] as const
    const folderDetail = directory.folders.length === 0
        ? "None yet."
        : `${folderParts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`).join(", ")}.`
    const unverified = directory.users.filter((user) => !user.emailVerified).length
    const bannedUsers = directory.users.filter((user) => Boolean(user.bannedAt))

    const userDetailParts = [
        unverified > 0 ? `${unverified} unverified` : "All verified",
        bannedUsers.length > 0 ? `${bannedUsers.length} banned` : null,
    ].filter(Boolean)

    const totals = [
        {
            label: "Videos",
            value: activeVideos.length.toLocaleString(),
            detail: `${publicVideos} public${notReady > 0 ? `, ${notReady} not ready` : ""}${trashedVideos.length > 0 ? `, ${trashedVideos.length} in trash` : ""}.`,
        },
        {
            label: "Folders",
            value: directory.folders.length.toLocaleString(),
            detail: folderDetail,
        },
        {
            label: "Users",
            value: directory.users.length.toLocaleString(),
            detail: `${userDetailParts.join(", ")}.`,
        },
    ]

    return (
        <main className="relative isolate mx-auto flex w-full max-w-7xl flex-col gap-10 pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Admin</h1>
                    <p className="mt-2 max-w-[65ch] text-muted-foreground">
                        Every video, folder, and account on this server, and the settings that apply to all of them.
                    </p>
                </div>
                <Button variant="outline" asChild className="w-fit">
                    <Link href={ROUTES.adminStatistics}>
                        <BarChart3 />
                        Statistics
                    </Link>
                </Button>
            </header>

            <QueueLive initial={queue}>
                <NowEncoding />

                <TotalsStrip totals={totals} />

                <AdminTabs initialTab={initialTab}>
                    <TabsList className="h-auto flex-wrap justify-start">
                        <TabsTrigger value="videos" className="gap-2">
                            Videos
                            <Badge variant="secondary">{activeVideos.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="folders" className="gap-2">
                            Folders
                            <Badge variant="secondary">{directory.folders.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="users" className="gap-2">
                            Users
                            <Badge variant="secondary">{directory.users.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="banned" className="gap-2">
                            Banned
                            <Badge variant={bannedUsers.length > 0 ? "destructive" : "secondary"}>{bannedUsers.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="queue" className="gap-2">
                            Queue
                            <QueueTabBadge />
                        </TabsTrigger>
                        <TabsTrigger value="trash" className="gap-2">
                            Trash
                            <Badge variant="secondary">{trashedVideos.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="settings">Settings</TabsTrigger>
                    </TabsList>

                    <TabsContent value="videos" className="mt-6">
                        <TableSection
                            description={canManage
                                ? "Every upload on the server. You can edit or delete any of them."
                                : "Every upload on the server, including ones still processing."}
                        >
                            <VideosTableV1 videos={activeVideos} canManage={canManage} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="folders" className="mt-6">
                        <TableSection
                            description={canManage
                                ? "You can rename or delete any folder. Deleting one moves its videos out of it, and its folder-only videos become private."
                                : "Folders in every workspace."}
                        >
                            <FoldersTableV1 folders={directory.folders} canManage={canManage} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="users" className="mt-6">
                        <TableSection
                            description={canManage
                                ? "You can edit, ban, or unban any account below your role. Making someone super admin turns you into an admin, because there is only one."
                                : "You can change roles or ban and unban accounts below your role. Passwords are never shown."}
                        >
                            <UsersTableV1 users={directory.users} actorRole={actorRole} />
                        </TableSection>
                    </TabsContent>

                    <TabsContent value="banned" className="mt-6">
                        <TableSection
                            description="Accounts with an active permanent or temporary ban. Banned users are signed out and blocked from signing in or using personal API keys."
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
                                ? "Deleted videos stay here for 30 days before permanent deletion, and still count toward storage. You can restore or permanently delete any of them."
                                : "Deleted videos stay here for 30 days before permanent deletion, and still count toward storage."}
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
                        <SmtpSettingsForm {...smtp} />
                    </TabsContent>
                </AdminTabs>
            </QueueLive>
        </main>
    )
}
