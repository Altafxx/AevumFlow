import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FoldersTableV1 } from "./folders-table"
import { SummaryCardsV1 } from "./summary-cards"
import type { AdminDirectory } from "./types"
import { UsersTableV1 } from "./users-table"
import { VideosTableV1 } from "./videos-table"
import { ApiKeysTableV1 } from "./api-keys-table"
import { SiteSettingsForm } from "./settings-form"
import { SmtpSettingsForm } from "./smtp-form"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import type { SmtpAdminView } from "@/lib/smtp"

export function AdminPanelV1({
    directory,
    requireEmailVerification,
    requireApiKeyForPublic,
    homeHoverPreview,
    smtp,
}: {
    directory: AdminDirectory
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    homeHoverPreview: HomeHoverPreview
    smtp: SmtpAdminView
}) {
    return (
        <div className="flex flex-col gap-8 py-16">
            <div className="flex flex-col gap-2">
                <h1 className="text-3xl font-bold">Admin</h1>
                <p className="text-muted-foreground">Folders, videos, users, and site settings.</p>
            </div>

            <SummaryCardsV1 directory={directory} />

            <Tabs defaultValue="videos">
                <TabsList>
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
                    <TabsTrigger value="api-keys" className="gap-2">
                        API keys
                        <Badge variant="secondary">{directory.apiKeys.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="settings">Settings</TabsTrigger>
                </TabsList>

                <TabsContent value="videos" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Videos</CardTitle>
                            <CardDescription>
                                Every upload, including ones still processing. A view is one start of master.m3u8.
                                The same viewer counts again after 30 minutes.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <VideosTableV1 videos={directory.videos} />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="folders" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Folders</CardTitle>
                            <CardDescription>Folders used to group uploads. Storage is the video files inside each folder.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <FoldersTableV1 folders={directory.folders} />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="users" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Users</CardTitle>
                            <CardDescription>Registered accounts. Storage is the video files that account owns. Passwords are not shown.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <UsersTableV1 users={directory.users} />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="api-keys" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>API keys</CardTitle>
                            <CardDescription>
                                Uses count playback starts with that key. Segment requests are not counted.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ApiKeysTableV1 apiKeys={directory.apiKeys} />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="settings" className="mt-4" forceMount>
                    <Card>
                        <CardHeader>
                            <CardTitle>Settings</CardTitle>
                            <CardDescription>
                                Signup verification, and what a home-page video shows while the pointer is over it.
                                A GIF or muted preview is created for new uploads. A video that does not have one yet keeps the zoom.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <SiteSettingsForm
                                requireEmailVerification={requireEmailVerification}
                                requireApiKeyForPublic={requireApiKeyForPublic}
                                homeHoverPreview={homeHoverPreview}
                            />
                        </CardContent>
                    </Card>
                    <Card className="mt-4">
                        <CardHeader>
                            <CardTitle>Email</CardTitle>
                            <CardDescription>
                                SMTP settings used to verify new accounts. The password is not shown after it is saved.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <SmtpSettingsForm {...smtp} />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    )
}
