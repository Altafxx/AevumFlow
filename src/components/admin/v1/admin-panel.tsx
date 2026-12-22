import { ROUTES } from "@/lib/routes"
import Link from "next/link"
import { BarChart3 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FoldersTableV1 } from "./folders-table"
import { SummaryCardsV1 } from "./summary-cards"
import type { AdminDirectory } from "./types"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import { UsersTableV1 } from "./users-table"
import { VideosTableV1 } from "./videos-table"
import { QueueLive, QueuePanel, QueueTabBadge } from "./queue-panel"
import { TableCard } from "./resource-table"
import { SiteSettingsForm } from "./settings-form"
import { SmtpSettingsForm } from "./smtp-form"
import type { VideoQueueJob } from "./types"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import type { SmtpAdminView } from "@/lib/smtp"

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
    smtp,
    queue,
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
    smtp: SmtpAdminView
    queue: VideoQueueJob[]
}) {
    const canManage = isSuperAdminRole(actorRole)
    return (
        <div className="flex flex-col gap-8 py-16">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex flex-col gap-2">
                    <h1 className="text-3xl font-bold">Admin</h1>
                    <p className="text-muted-foreground">Folders, videos, users, and site settings.</p>
                </div>
                <Button variant="outline" asChild>
                    <Link href={ROUTES.adminStatistics} className="gap-2">
                        <BarChart3 />
                        Statistics
                    </Link>
                </Button>
            </div>

            <SummaryCardsV1 directory={directory} />

            <QueueLive initial={queue}>
            <Tabs defaultValue="videos">
                <TabsList className="h-auto flex-wrap justify-start">
                    <TabsTrigger value="queue" className="gap-2">
                        Queue
                        <QueueTabBadge />
                    </TabsTrigger>
                    <TabsTrigger value="videos" className="gap-2">
                        Videos
                        <Badge variant="secondary">{directory.videos.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="folders" className="gap-2">
                        Folders
                        <Badge variant="secondary">{directory.folders.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="users" className="gap-2">
                        Users
                        <Badge variant="secondary">{directory.users.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="settings">Settings</TabsTrigger>
                </TabsList>

                <TabsContent value="queue" className="mt-4">
                    <QueuePanel />
                </TabsContent>

                <TabsContent value="videos" className="mt-4">
                    <TableCard
                        title="Videos"
                        description={canManage
                            ? "You can edit or delete any video."
                            : "Every upload, including ones still processing."}
                    >
                        <VideosTableV1 videos={directory.videos} canManage={canManage} />
                    </TableCard>
                </TabsContent>

                <TabsContent value="folders" className="mt-4">
                    <TableCard
                        title="Folders"
                        description={canManage
                            ? "You can rename a folder or delete it. Videos in a deleted folder move outside it, and folder-only videos become private."
                            : "Folders used to group uploads."}
                    >
                        <FoldersTableV1 folders={directory.folders} canManage={canManage} />
                    </TableCard>
                </TabsContent>

                <TabsContent value="users" className="mt-4">
                    <TableCard
                        title="Users"
                        description={canManage
                            ? "You can edit any account. Promoting someone to super admin demotes you to admin. There is only one super admin."
                            : "You can change a guest or user to guest, user, or admin. Passwords are not shown."}
                    >
                        <UsersTableV1 users={directory.users} actorRole={actorRole} />
                    </TableCard>
                </TabsContent>

                <TabsContent value="settings" className="mt-4" forceMount>
                    <Card>
                        <CardHeader>
                            <CardTitle>Settings</CardTitle>
                            <CardDescription>
                                Signup verification, email and password changes, and what an Explore video shows while the pointer is over it.
                                A GIF or muted preview is created for new uploads. A video that does not have one yet keeps the zoom.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <SiteSettingsForm
                                requireEmailVerification={requireEmailVerification}
                                requireApiKeyForPublic={requireApiKeyForPublic}
                                requireEmailChangeCode={requireEmailChangeCode}
                                requirePasswordChangeCode={requirePasswordChangeCode}
                                homeHoverPreview={homeHoverPreview}
                                encodeWorkerConcurrency={encodeWorkerConcurrency}
                                thumbnailWorkerConcurrency={thumbnailWorkerConcurrency}
                                smtpEnabled={smtp.enabled}
                            />
                        </CardContent>
                    </Card>
                    <Card className="mt-4">
                        <CardHeader>
                            <CardTitle>Email</CardTitle>
                            <CardDescription>
                                SMTP settings used to send email. Email name is what people see, and From is the address. Turn SMTP off to stop every message. The password is not shown after it is saved.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <SmtpSettingsForm {...smtp} />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
            </QueueLive>
        </div>
    )
}
