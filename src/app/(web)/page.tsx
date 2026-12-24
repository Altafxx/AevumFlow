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
import { getServerTranslations } from "@/lib/i18n/server"

/** Builds the landing page title, description, and Open Graph metadata in the visitor's locale. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    const title = t("media.landing.metaTitle")
    const description = t("media.landing.metaDescription")
    return {
        title,
        description,
        openGraph: {
            title,
            description,
            images: ["/landing/hero-still.jpg"],
        },
    }
}

const extras = [
    { title: "media.landing.extras.workspaces.title", body: "media.landing.extras.workspaces.body" },
    { title: "media.landing.extras.folders.title", body: "media.landing.extras.folders.body" },
    { title: "media.landing.extras.playback.title", body: "media.landing.extras.playback.body" },
    { title: "media.landing.extras.twoFactor.title", body: "media.landing.extras.twoFactor.body" },
] as const

/** Public landing page at `/` introducing AevumFlow and adapting CTAs to the visitor's sign-in and upload permissions. */
export default async function LandingPage() {
    const session = await getServerSession(authOptions)
    const { t } = await getServerTranslations()
    const signedIn = Boolean(session?.user)
    const canUpload = roleHasPermission(session?.user?.role, Permission.VIDEO_CREATE)
    const stages = [t("media.landing.stage.stored"), t("media.landing.stage.thumbnail"), "360p", "720p", "1080p", t("media.landing.stage.preview")]

    const primary = signedIn
        ? { href: ROUTES.home, label: t("media.landing.openWorkspace") }
        : { href: ROUTES.register, label: t("login.createAccount") }
    const secondary = canUpload
        ? { href: ROUTES.upload, label: t("nav.upload") }
        : { href: ROUTES.explore, label: t("media.landing.browsePublic") }

    return (
        <main className="relative isolate mx-auto max-w-6xl pb-24 pt-14 sm:pt-20">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <section aria-labelledby="hero-heading">
                <h1
                    id="hero-heading"
                    className="max-w-[14ch] text-[clamp(2.6rem,7.2vw,5.75rem)] font-bold leading-[0.98] tracking-tight"
                >
                    {t("media.landing.hero")}
                </h1>
                <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                    <p className="max-w-[58ch] text-lg leading-relaxed text-[#5B6178] dark:text-slate-300">
                        {t("media.landing.heroBody")}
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
                        {t("media.landing.haveAccount")}{" "}
                        <Link href={ROUTES.login} className="font-medium text-[#2563EB] underline-offset-4 hover:underline dark:text-blue-400">
                            {t("nav.signIn")}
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
                        alt={t("media.landing.heroAlt")}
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
                            <span className="text-sm font-semibold">{t("media.landing.demoTitle")}</span>
                            <span className="ml-auto text-xs tabular-nums text-white/70">0:24</span>
                        </div>
                        <div className="relative mt-4 h-1.5 rounded-full bg-white/20" role="img" aria-label={t("media.landing.progressLabel")}>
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
                    {t("media.landing.stagesCaption")}
                </figcaption>
            </figure>

            <section aria-labelledby="scope-heading" className="mt-28 grid gap-10 lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-16">
                <div>
                    <h2 id="scope-heading" className="text-3xl font-bold leading-tight tracking-tight">
                        {t("media.landing.scopeHeading")}
                    </h2>
                    <p className="mt-4 leading-relaxed text-[#5B6178] dark:text-slate-400">
                        {t("media.landing.scopeBody")}
                    </p>
                </div>
                <ScopePicker />
            </section>

            <section aria-labelledby="extras-heading" className="mt-28">
                <h2 id="extras-heading" className="max-w-[24ch] text-3xl font-bold leading-tight tracking-tight">
                    {t("media.landing.extrasHeading")}
                </h2>
                <dl className="mt-10 grid gap-x-16 gap-y-10 sm:grid-cols-2">
                    {extras.map((item) => (
                        <div key={item.title} className="max-w-[46ch]">
                            <dt className="font-semibold">{t(item.title)}</dt>
                            <dd className="mt-2 leading-relaxed text-[#5B6178] dark:text-slate-400">{t(item.body)}</dd>
                        </div>
                    ))}
                </dl>
            </section>
        </main>
    )
}
