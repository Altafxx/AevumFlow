import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FoldersTableV1 } from "./folders-table"
import { SummaryCardsV1 } from "./summary-cards"
import type { AdminDirectory } from "./types"
import { UsersTableV1 } from "./users-table"
import { VideosTableV1 } from "./videos-table"

export function AdminPanelV1({ directory }: { directory: AdminDirectory }) {
    return (
        <div className="flex flex-col gap-8 py-16">
            <div className="flex flex-col gap-2">
                <h1 className="text-3xl font-bold">Admin</h1>
                <p className="text-muted-foreground">Folders, videos, and users.</p>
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
                </TabsList>

                <TabsContent value="videos" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Videos</CardTitle>
                            <CardDescription>Every upload, including ones still processing.</CardDescription>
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
                            <CardDescription>Folders used to group uploads.</CardDescription>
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
                            <CardDescription>Registered accounts. Passwords are not shown.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <UsersTableV1 users={directory.users} />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    )
}
