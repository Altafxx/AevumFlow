"use client"

import Link from "next/link"
import { Folder, UserRound, Video } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ApiKeysTableV1 } from "./api-keys-table"
import { displayName, formatBytes } from "./format"
import { ResourceTableV1 } from "./resource-table"
import { isSuperAdminRole, type Role } from "@/lib/permission-map"
import type { UsageStatistics } from "./types"

export function StatisticsPanelV1({
    stats,
    actorRole = "GUEST",
    personal = false,
}: {
    stats: UsageStatistics
    actorRole?: Role
    personal?: boolean
}) {
    const canDisableKeys = !personal && isSuperAdminRole(actorRole)
    const views = stats.videos.reduce((total, video) => total + video.viewCount, 0)
    const storage = stats.videos.reduce((total, video) => total + video.storageBytes, 0)
    const uses = stats.apiKeys.reduce((total, key) => total + key.useCount, 0)
    const cards = [
        {
            label: "Views",
            value: views.toLocaleString(),
            detail: "Playback starts. The same viewer counts again after 30 minutes.",
        },
        {
            label: "Storage",
            value: formatBytes(storage),
            detail: personal
                ? "Video files, previews, and manifests for your uploads."
                : "Video files, previews, and manifests for every account.",
        },
        {
            label: "API key uses",
            value: uses.toLocaleString(),
            detail: "Playback starts made with a key. Segment requests are not counted.",
        },
    ]

    return (
        <div className="flex flex-col gap-8 py-16">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex flex-col gap-2">
                    <h1 className="text-3xl font-bold">Statistics</h1>
                    <p className="text-muted-foreground">
                        {personal
                            ? "Views, storage, and API key use for your account."
                            : "Views, API key use, and storage by video, folder, and account."}
                    </p>
                </div>
                {personal ? null : (
                    <Button variant="outline" asChild>
                        <Link href="/admin">Admin</Link>
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {cards.map((card) => (
                    <Card key={card.label}>
                        <CardHeader>
                            <CardDescription>{card.label}</CardDescription>
                            <CardTitle>{card.value}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-sm text-muted-foreground">{card.detail}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <Tabs defaultValue="videos">
                <TabsList>
                    <TabsTrigger value="videos" className="gap-2">
                        Videos
                        <Badge variant="secondary">{stats.videos.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="folders" className="gap-2">
                        Folders
                        <Badge variant="secondary">{stats.folders.length}</Badge>
                    </TabsTrigger>
                    {personal ? null : (
                        <TabsTrigger value="accounts" className="gap-2">
                            Accounts
                            <Badge variant="secondary">{stats.accounts.length}</Badge>
                        </TabsTrigger>
                    )}
                    <TabsTrigger value="api-keys" className="gap-2">
                        API keys
                        <Badge variant="secondary">{stats.apiKeys.length}</Badge>
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="videos" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Videos</CardTitle>
                            <CardDescription>A view is one start of master.m3u8.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ResourceTableV1
                                rows={stats.videos}
                                getRowKey={(video) => video.id}
                                initialSorting={[{ id: "views", desc: true }]}
                                empty={{
                                    title: "No videos",
                                    description: "Uploaded videos will show up here.",
                                    icon: Video,
                                }}
                                columns={[
                                    {
                                        id: "title",
                                        header: "Title",
                                        sortValue: (video) => video.title,
                                        cell: (video) => (
                                            <Button variant="link" size="sm" className="h-auto max-w-64 px-0" asChild>
                                                <Link href={`/${video.id}`} className="truncate">
                                                    {video.title}
                                                </Link>
                                            </Button>
                                        ),
                                    },
                                    {
                                        id: "folder",
                                        header: "Folder",
                                        sortValue: (video) => video.folderName,
                                        cell: (video) => displayName(video.folderName),
                                    },
                                    {
                                        id: "owner",
                                        header: "Owner",
                                        sortValue: (video) => video.ownerName,
                                        cell: (video) => displayName(video.ownerName),
                                    },
                                    {
                                        id: "views",
                                        header: "Views",
                                        sortValue: (video) => video.viewCount,
                                        cell: (video) => video.viewCount.toLocaleString(),
                                    },
                                    {
                                        id: "storage",
                                        header: "Storage",
                                        className: "whitespace-nowrap",
                                        sortValue: (video) => video.storageBytes,
                                        cell: (video) => formatBytes(video.storageBytes),
                                    },
                                ]}
                            />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="folders" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Folders</CardTitle>
                            <CardDescription>Storage is the video files inside each folder.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ResourceTableV1
                                rows={stats.folders}
                                getRowKey={(folder) => folder.id}
                                initialSorting={[{ id: "storage", desc: true }]}
                                empty={{
                                    title: "No folders",
                                    description: "Folders created for uploads will show up here.",
                                    icon: Folder,
                                }}
                                columns={[
                                    {
                                        id: "name",
                                        header: "Name",
                                        sortValue: (folder) => folder.name,
                                        cell: (folder) => <span className="font-medium">{folder.name}</span>,
                                    },
                                    {
                                        id: "owner",
                                        header: "Owner",
                                        sortValue: (folder) => folder.ownerName,
                                        cell: (folder) => displayName(folder.ownerName),
                                    },
                                    {
                                        id: "videos",
                                        header: "Videos",
                                        sortValue: (folder) => folder.videoCount,
                                        cell: (folder) => folder.videoCount,
                                    },
                                    {
                                        id: "storage",
                                        header: "Storage",
                                        className: "whitespace-nowrap",
                                        sortValue: (folder) => folder.storageBytes,
                                        cell: (folder) => formatBytes(folder.storageBytes),
                                    },
                                ]}
                            />
                        </CardContent>
                    </Card>
                </TabsContent>

                {personal ? null : (
                <TabsContent value="accounts" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Accounts</CardTitle>
                            <CardDescription>Storage is the video files that account owns.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ResourceTableV1
                                rows={stats.accounts}
                                getRowKey={(account) => account.id}
                                initialSorting={[{ id: "storage", desc: true }]}
                                empty={{
                                    title: "No accounts",
                                    description: "Registered accounts will show up here.",
                                    icon: UserRound,
                                }}
                                columns={[
                                    {
                                        id: "name",
                                        header: "Name",
                                        sortValue: (account) => account.name,
                                        cell: (account) => <span className="font-medium">{displayName(account.name)}</span>,
                                    },
                                    {
                                        id: "email",
                                        header: "Email",
                                        sortValue: (account) => account.email,
                                        cell: (account) => (
                                            <span className="block max-w-64 truncate">{displayName(account.email)}</span>
                                        ),
                                    },
                                    {
                                        id: "videos",
                                        header: "Videos",
                                        sortValue: (account) => account.videoCount,
                                        cell: (account) => account.videoCount,
                                    },
                                    {
                                        id: "storage",
                                        header: "Storage",
                                        className: "whitespace-nowrap",
                                        sortValue: (account) => account.storageBytes,
                                        cell: (account) => formatBytes(account.storageBytes),
                                    },
                                ]}
                            />
                        </CardContent>
                    </Card>
                </TabsContent>
                )}

                <TabsContent value="api-keys" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>API keys</CardTitle>
                            <CardDescription>
                                {canDisableKeys
                                    ? "Disabling a key stops it from playing videos."
                                    : "Playback starts made with each key."}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ApiKeysTableV1 apiKeys={stats.apiKeys} canDisable={canDisableKeys} />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    )
}
