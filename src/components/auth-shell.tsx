import { ROUTES } from "@/lib/routes"
import { Play } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

/** Renders the split-screen authentication layout with the brand link, form slot, and decorative hero preview panel. */
export function AuthShell({
    children,
    caption,
    progress,
}: {
    children: React.ReactNode
    caption: string
    progress: number
}) {
    return (
        <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="flex flex-col px-6 py-6 sm:px-10 sm:py-8">
                <Link
                    href={ROUTES.landing}
                    className="inline-flex items-center gap-2 self-start rounded-md font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <span aria-hidden className="h-1.5 w-1.5 translate-y-px rounded-full bg-primary" />
                    AevumFlow
                </Link>
                <div className="flex flex-1 items-center">
                    <div className="mx-auto w-full max-w-sm py-12">
                        {children}
                    </div>
                </div>
            </div>

            <div aria-hidden className="relative hidden p-3 lg:block">
                <div className="relative h-full overflow-hidden rounded-2xl bg-[#1B1F3A]">
                    <Image
                        src="/landing/hero-still.jpg"
                        alt=""
                        fill
                        priority
                        sizes="55vw"
                        className="object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A] via-[#1B1F3A]/70 to-transparent px-8 pb-8 pt-40">
                        <p className="max-w-[18ch] text-3xl font-bold leading-tight tracking-tight text-white">
                            {caption}
                        </p>
                        <div className="mt-8 flex items-center gap-3 text-white">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                                <Play size={16} className="translate-x-px fill-white" />
                            </span>
                            <span className="text-sm font-semibold">Breaking waves</span>
                            <span className="ml-auto text-xs tabular-nums text-white/70">0:24</span>
                        </div>
                        <div className="relative mt-4 h-1.5 rounded-full bg-white/20">
                            <div
                                className="absolute inset-y-0 left-0 rounded-full bg-[#F5A524]"
                                style={{ width: `${progress}%` }}
                            />
                            <span
                                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
                                style={{ left: `${progress}%` }}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </main>
    )
}
