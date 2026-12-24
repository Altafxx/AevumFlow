import { ROUTES } from "@/lib/routes"
import { Button } from "@/components/ui/button"
import { ScopePicker } from "@/components/landing/scope-picker"
import { authOptions } from "@/lib/auth-options"
import { Permission, roleHasPermission } from "@/lib/permission-map"
import { Play } from "lucide-react"
import type { Metadata } from "next"
import { getServerSession } from "next-auth"
import Image from "next/image"
import Link from "next/link"

const description =
    "Upload a video and AevumFlow encodes it into an HLS stream on your own server, then lets you decide exactly who can watch it."

export const metadata: Metadata = {
    title: "AevumFlow — Stream videos from your own server",
    description,
    openGraph: {
        title: "AevumFlow — Stream videos from your own server",
        description,
        images: ["/landing/hero-still.jpg"],
    },
}

const stages = ["Stored", "Thumbnail", "360p", "720p", "1080p", "Preview"]

const extras = [
    {
        title: "Workspaces and roles",
        body: "Invite people as Owner, Admin, Member, or Viewer. Admins manage everything, members manage their own uploads, and viewers only watch.",
    },
    {
        title: "Folders with their own privacy",
        body: "A folder is open to the whole workspace, to people you invite, or only to you. Moving videos between folders never changes their links.",
    },
    {
        title: "Playback in other apps",
        body: "Create an API key and add it to a playlist link to play your videos in any HLS player. Keys expire after three months unless you choose otherwise.",
    },
    {
        title: "Two-factor sign-in",
        body: "Ask for a code from an authenticator app or by email when you sign in. Thumbnails stay private and follow the same rules as the video.",
    },
]

/** Public landing page at `/` introducing AevumFlow and adapting CTAs to the visitor's sign-in and upload permissions. */
export default async function LandingPage() {
    const session = await getServerSession(authOptions)
    const signedIn = Boolean(session?.user)
    const canUpload = roleHasPermission(session?.user?.role, Permission.VIDEO_CREATE)

    const primary = signedIn
        ? { href: ROUTES.home, label: "Open your workspace" }
        : { href: ROUTES.register, label: "Create an account" }
    const secondary = canUpload
        ? { href: ROUTES.upload, label: "Upload" }
        : { href: ROUTES.explore, label: "Browse public videos" }

    return (
        <main className="relative isolate mx-auto max-w-6xl pb-24 pt-14 sm:pt-20">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <section aria-labelledby="hero-heading">
                <h1
                    id="hero-heading"
                    className="max-w-[14ch] text-[clamp(2.6rem,7.2vw,5.75rem)] font-bold leading-[0.98] tracking-tight"
                >
                    Your videos, streamed from your own server.
                </h1>
                <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                    <p className="max-w-[58ch] text-lg leading-relaxed text-[#5B6178] dark:text-slate-300">
                        Upload a file and AevumFlow encodes it into adaptive HLS. Then decide who can watch it: everyone, your workspace, one folder, or only you.
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <Button asChild size="lg" className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
                            <Link href={primary.href}>{primary.label}</Link>
                        </Button>
                        <Button asChild size="lg" variant="outline">
                            <Link href={secondary.href}>{secondary.label}</Link>
                        </Button>
                    </div>
                </div>
                {signedIn ? null : (
                    <p className="mt-4 text-sm text-[#5B6178] dark:text-slate-400">
                        Already have an account?{" "}
                        <Link href={ROUTES.login} className="font-medium text-[#2563EB] underline-offset-4 hover:underline dark:text-blue-400">
                            Sign in
                        </Link>
                    </p>
                )}
            </section>

            <figure className="relative mt-14">
                <div aria-hidden className="pointer-events-none absolute -inset-x-10 -bottom-20 -top-24 -z-10 sm:-inset-x-24">
                    {/* Pre-blurred with faded edges: Safari clips large CSS blur filters to the element box. */}
                    <Image
                        src="/landing/hero-glow.webp"
                        alt=""
                        fill
                        unoptimized
                        className="object-fill opacity-70 dark:opacity-90"
                    />
                </div>
                <div className="relative overflow-hidden rounded-2xl bg-[#1B1F3A] shadow-[0_40px_80px_-40px_rgba(27,31,58,0.65)]">
                    <Image
                        src="/landing/hero-still.jpg"
                        alt="Aerial view of waves breaking over a rocky point, playing in the AevumFlow player"
                        width={1920}
                        height={1080}
                        priority
                        sizes="(min-width: 1152px) 1152px, 100vw"
                        className="aspect-[4/3] h-auto w-full object-cover sm:aspect-video"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A]/95 via-[#1B1F3A]/60 to-transparent px-4 pb-4 pt-16 sm:px-6 sm:pb-5">
                        <div className="flex items-center gap-3 text-white">
                            <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                                <Play size={16} className="translate-x-px fill-white" />
                            </span>
                            <span className="text-sm font-semibold">Breaking waves</span>
                            <span className="ml-auto text-xs tabular-nums text-white/70">0:24</span>
                        </div>
                        <div className="relative mt-4 h-1.5 rounded-full bg-white/20" role="img" aria-label="Encoding progress through six stages, from stored to preview">
                            <div className="landing-buffer absolute inset-0 rounded-full bg-[#F5A524]" />
                            {stages.slice(1).map((stage, index) => (
                                <span
                                    key={stage}
                                    aria-hidden
                                    className="absolute top-0 h-full w-0.5 bg-[#1B1F3A]"
                                    style={{ left: `${((index + 1) / stages.length) * 100}%` }}
                                />
                            ))}
                            <span aria-hidden className="landing-playhead absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" />
                        </div>
                        <ol className="mt-2 grid grid-cols-6 text-[10px] text-white/75 sm:text-xs">
                            {stages.map((stage) => (
                                <li key={stage} className="truncate">{stage}</li>
                            ))}
                        </ol>
                    </div>
                </div>
                <figcaption className="mt-4 max-w-[62ch] text-sm leading-relaxed text-[#5B6178] dark:text-slate-400">
                    Every upload moves through these stages in the background, oldest first: the file is stored, a thumbnail is made, each resolution up to the source&apos;s own is encoded, and a short preview is cut for hovering.
                </figcaption>
            </figure>

            <section aria-labelledby="scope-heading" className="mt-28 grid gap-10 lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-16">
                <div>
                    <h2 id="scope-heading" className="text-3xl font-bold leading-tight tracking-tight">
                        Each video has one audience, and you pick it.
                    </h2>
                    <p className="mt-4 leading-relaxed text-[#5B6178] dark:text-slate-400">
                        New uploads start at Workspace. Being an owner or staff does not get anyone past a video&apos;s scope.
                    </p>
                </div>
                <ScopePicker />
            </section>

            <section aria-labelledby="extras-heading" className="mt-28">
                <h2 id="extras-heading" className="max-w-[24ch] text-3xl font-bold leading-tight tracking-tight">
                    Built for a team sharing one library.
                </h2>
                <dl className="mt-10 grid gap-x-16 gap-y-10 sm:grid-cols-2">
                    {extras.map((item) => (
                        <div key={item.title} className="max-w-[46ch]">
                            <dt className="font-semibold">{item.title}</dt>
                            <dd className="mt-2 leading-relaxed text-[#5B6178] dark:text-slate-400">{item.body}</dd>
                        </div>
                    ))}
                </dl>
            </section>
        </main>
    )
}
