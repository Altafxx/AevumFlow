import { HomeProcessingRefresh } from "@/components/home-processing-refresh"
import { HomeVideoCard } from "@/components/home-video-card"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path"
import { videoThumbnailUrl } from "@/lib/thumbnail-storage"
import { ROUTES } from "@/lib/routes"
import { hoverMediaAvailable } from "@/lib/video-preview-files"

const THUMBNAIL_WAIT_MS = 10 * 60 * 1000

export type GridVideo = {
    id: number
    publicId: string
    title: string
    description: string | null
    path: string
    thumbnail: string | null
    createdAt: Date
    isProcessing: boolean
    isReady: boolean
    folderName?: string | null
    workspaceName?: string | null
}

function awaitingThumbnail(video: { thumbnail: string | null; createdAt: Date }) {
    return !video.thumbnail && Date.now() - new Date(video.createdAt).getTime() < THUMBNAIL_WAIT_MS
}

export async function VideoGrid({
    videos,
    hoverPreview,
    empty,
}: {
    videos: GridVideo[]
    hoverPreview: HomeHoverPreview
    empty?: React.ReactNode
}) {
    const previews = await Promise.all(videos.map((video) => hoverMediaAvailable(video.path)))

    return (
        <>
            <HomeProcessingRefresh
                pending={videos
                    .filter((video) => video.isProcessing || awaitingThumbnail(video))
                    .map((video) => ({ id: video.id, isProcessing: video.isProcessing, thumbnail: video.thumbnail }))}
            />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {videos.map((video, index) => {
                    const preview = previews[index]
                    const hover: HomeHoverPreview =
                        hoverPreview === "gif" && !preview?.gif
                            ? "zoom"
                            : hoverPreview === "video" && !preview?.video
                                ? "zoom"
                                : hoverPreview

                    return (
                        <HomeVideoCard
                            key={video.id}
                            href={ROUTES.video(video.publicId)}
                            title={video.title}
                            description={video.description}
                            createdLabel={new Date(video.createdAt).toLocaleString()}
                            thumbnailSrc={videoThumbnailUrl(video) ?? placeholderThumbnailUrl}
                            isProcessing={video.isProcessing}
                            isReady={video.isReady}
                            folderName={video.folderName ?? null}
                            workspaceName={video.workspaceName ?? null}
                            hover={hover}
                            gifSrc={preview?.gif ? ROUTES.preview(video.publicId, "gif") : null}
                            videoSrc={preview?.video ? ROUTES.preview(video.publicId, "video") : null}
                        />
                    )
                })}
                {videos.length === 0 && empty ? <div className="col-span-full">{empty}</div> : null}
            </div>
        </>
    )
}
