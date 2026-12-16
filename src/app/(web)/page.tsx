import { HomeProcessingRefresh } from "@/components/home-processing-refresh";
import { HomeVideoCard } from "@/components/home-video-card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { fetchPublicVideos, fetchUserVideos } from "../action/video";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { Upload } from "lucide-react";
import { roleHasPermission } from "@/lib/permission-map";
import { getSiteSettings } from "@/lib/site-settings";
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path";
import { hoverMediaAvailable } from "@/lib/video-preview-files";
import type { HomeHoverPreview } from "@/lib/hover-preview";

export default async function Home() {
  // Get current user session
  const session = await getServerSession(authOptions);
  const canUpload = roleHasPermission(session?.user?.role, "VIDEO_CREATE");

  // Fetch videos based on authentication status
  const [videos, settings] = await Promise.all([
    session?.user?.id ? fetchUserVideos(session.user.id) : fetchPublicVideos(),
    getSiteSettings(),
  ]);
  const previews = await Promise.all(videos.map((video) => hoverMediaAvailable(video.path)));

  return (
    <main className="flex flex-col min-h-screen py-24 space-y-16">
      <div className="text-center space-y-6 relative">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-primary/10 rounded-full blur-3xl" />
        <h1 className="relative text-5xl font-bold inline-flex items-center justify-center gap-3">
          {/* <span className="absolute -left-4 w-2 h-2 bg-primary rounded-full translate-y-[2px]" /> */}
          AevumFlow
        </h1>
        <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
          A modern video hosting platform built with Next.js and NGINX. Upload, stream, and share your videos with ease.
        </p>
        <div className="flex items-center justify-center gap-4">
          {canUpload && (
            <Button asChild size="lg">
              <Link href="/upload" className="flex items-center gap-2">
                <Upload size={20} />
                Upload Video
              </Link>
            </Button>
          )}
          <Button variant="outline" size="lg" asChild>
            <Link href="#explore">
              Explore Videos
            </Link>
          </Button>
        </div>
      </div>

      <HomeProcessingRefresh
        pending={videos
          .filter((video) => video.isProcessing || (!video.thumbnail && Date.now() - new Date(video.createdAt).getTime() < 10 * 60 * 1000))
          .map((video) => ({
            id: video.id,
            isProcessing: video.isProcessing,
            thumbnail: video.thumbnail,
          }))}
      />
      <div id="explore" className="max-w-7xl w-full py-8 mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {videos && videos.map((video, index) => {
          const preview = previews[index]
          const hover: HomeHoverPreview =
            settings.homeHoverPreview === "gif" && !preview?.gif
              ? "zoom"
              : settings.homeHoverPreview === "video" && !preview?.video
                ? "zoom"
                : settings.homeHoverPreview

          return (
            <HomeVideoCard
              key={video.id}
              href={`/${video.id}`}
              title={video.title}
              description={video.description}
              createdLabel={new Date(video.createdAt).toLocaleString()}
              thumbnailSrc={video.thumbnail ? `http://${process.env.MINIO_ENDPOINT}:${process.env.MINIO_PORT}` + video.thumbnail + ".webp" : placeholderThumbnailUrl}
              isProcessing={video.isProcessing}
              isReady={video.isReady}
              folderName={video.folder?.name ?? null}
              hover={hover}
              gifSrc={preview?.gif ? `/previews/${video.id}?kind=gif` : null}
              videoSrc={preview?.video ? `/previews/${video.id}?kind=video` : null}
            />
          )
        })}
        {videos.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-16 space-y-4">
            <div className="w-16 h-16 border-2 rounded-full flex items-center justify-center">
              <Upload size={24} className="text-muted-foreground" />
            </div>
            <p className="text-lg font-medium">No videos found</p>
            <p className="text-muted-foreground">
              {canUpload ? "Be the first to upload a video!" : "Videos you can view will show up here."}
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
