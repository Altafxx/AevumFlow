import { ROUTES } from "@/lib/routes"
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { fetchExploreVideos } from "../../action/video";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { Globe, Upload } from "lucide-react";
import { fetchWorkspaceNav } from "@/app/action/workspace";
import { getSiteSettings } from "@/lib/site-settings";
import { VideoGrid } from "@/components/video-grid";

export default async function ExplorePage() {
  const session = await getServerSession(authOptions);
  const nav = session?.user?.id ? await fetchWorkspaceNav() : null;
  const canUpload = nav?.canUpload ?? false;

  const [videos, settings] = await Promise.all([
    fetchExploreVideos(),
    getSiteSettings(),
  ]);

  return (
    <main className="flex flex-col min-h-screen py-24 space-y-16">
      <div className="text-center space-y-6 relative">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-primary/10 rounded-full blur-3xl" />
        <h1 className="relative text-5xl font-bold inline-flex items-center justify-center gap-3">
          Explore
        </h1>
        <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
          Public videos from every workspace on AevumFlow.
        </p>
        <div className="flex items-center justify-center gap-4">
          {canUpload && (
            <Button asChild size="lg">
              <Link href={ROUTES.upload} className="flex items-center gap-2">
                <Upload size={20} />
                Upload video
              </Link>
            </Button>
          )}
          {session?.user?.id && (
            <Button variant="outline" size="lg" asChild>
              <Link href={ROUTES.home}>Your workspace</Link>
            </Button>
          )}
        </div>
      </div>

      <div id="explore" className="max-w-7xl w-full py-8 mx-auto">
        <VideoGrid
          videos={videos.map((video) => ({ ...video, workspaceName: video.workspace.name }))}
          hoverPreview={settings.homeHoverPreview}
          empty={
            <div className="flex flex-col items-center justify-center py-16 space-y-4">
              <div className="w-16 h-16 border-2 rounded-full flex items-center justify-center">
                <Globe size={24} className="text-muted-foreground" />
              </div>
              <p className="text-lg font-medium">No public videos yet</p>
              <p className="text-muted-foreground">
                Videos set to Public show up here.
              </p>
            </div>
          }
        />
      </div>
    </main>
  );
}
