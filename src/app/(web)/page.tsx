import { ROUTES } from "@/lib/routes"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { authOptions } from "@/lib/auth-options"
import { Permission, roleHasPermission } from "@/lib/permission-map"
import { BookOpen, Clapperboard, FolderClosed, KeyRound, Upload } from "lucide-react"
import { getServerSession } from "next-auth"
import Link from "next/link"

const features = [
    {
        icon: Clapperboard,
        title: "Play it back",
        description: "Each upload becomes an HLS stream. Watch it in the browser, or open the master playlist in another player.",
    },
    {
        icon: FolderClosed,
        title: "Keep a library",
        description: "A video can be public, shared with your workspace, shared with one folder's members, or kept to yourself. New uploads are shared with the workspace.",
    },
    {
        icon: KeyRound,
        title: "Hand out a key",
        description: "An API key plays videos your account can watch. Add it to the playback URL. A new key lasts three months unless you choose another date or turn expiry off.",
    },
]

const steps = [
    {
        title: "Upload",
        description: "Add a title and, if you want, a folder and a description. The file is stored before encoding starts.",
    },
    {
        title: "Encode",
        description: "A thumbnail is made first, then each resolution, then a short hover preview. One video encodes at a time.",
    },
    {
        title: "Watch",
        description: "Open the video page, or copy the playlist link. A view is one start of that playlist, not each segment.",
    },
]

export default async function LandingPage() {
    const session = await getServerSession(authOptions)
    const canUpload = roleHasPermission(session?.user?.role, Permission.VIDEO_CREATE)

    return (
        <main className="flex flex-col gap-20 py-24">
            <section className="relative mx-auto max-w-3xl space-y-6 text-center">
                <div className="absolute left-1/2 top-0 h-40 w-40 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
                <p className="relative text-sm font-medium text-primary">Video hosting</p>
                <h1 className="relative text-5xl font-bold tracking-tight sm:text-6xl">AevumFlow</h1>
                <p className="relative text-lg text-muted-foreground">
                    A modern video hosting platform built with Next.js and NGINX. Upload, stream, and share your videos with ease.
                </p>
                <div className="relative flex flex-wrap items-center justify-center gap-3">
                    {session?.user ? (
                        <Button asChild size="lg">
                            <Link href={ROUTES.home}>Go to your workspace</Link>
                        </Button>
                    ) : null}
                    <Button asChild size="lg" variant={session?.user ? "outline" : "default"}>
                        <Link href={ROUTES.explore}>Explore videos</Link>
                    </Button>
                    {canUpload ? (
                        <Button asChild size="lg" variant="outline">
                            <Link href={ROUTES.upload} className="flex items-center gap-2">
                                <Upload size={18} />
                                Upload
                            </Link>
                        </Button>
                    ) : session?.user ? null : (
                        <Button asChild size="lg" variant="outline">
                            <Link href={ROUTES.login}>Sign in</Link>
                        </Button>
                    )}
                    <Button asChild size="lg" variant="ghost">
                        <Link href={ROUTES.docs} className="flex items-center gap-2">
                            <BookOpen size={18} />
                            Read the docs
                        </Link>
                    </Button>
                </div>
            </section>

            <section className="mx-auto grid w-full max-w-5xl gap-4 md:grid-cols-3">
                {features.map((feature) => {
                    const Icon = feature.icon
                    return (
                        <Card key={feature.title}>
                            <CardHeader>
                                <Icon className="text-primary" />
                                <CardTitle>{feature.title}</CardTitle>
                                <CardDescription>{feature.description}</CardDescription>
                            </CardHeader>
                        </Card>
                    )
                })}
            </section>

            <section className="mx-auto w-full max-w-5xl space-y-6">
                <div className="space-y-2 text-center">
                    <h2 className="text-2xl font-semibold">From a file to a stream</h2>
                    <p className="text-muted-foreground">The library is one step away. Encoding continues after the upload is stored.</p>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                    {steps.map((step, index) => (
                        <Card key={step.title}>
                            <CardHeader>
                                <p className="text-sm font-medium text-primary">{index + 1}</p>
                                <CardTitle>{step.title}</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-sm text-muted-foreground">{step.description}</p>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </section>
        </main>
    )
}
