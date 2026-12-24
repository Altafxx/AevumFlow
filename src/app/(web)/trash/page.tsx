import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { fetchTrashedVideos } from "@/app/action/video"
import { TrashList } from "@/components/trash-list"
import { ROUTES } from "@/lib/routes"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Trash",
}

/** Workspace trash page where signed-in users restore or permanently delete trashed videos; redirects unauthenticated visitors to `/login`. */
export default async function TrashPage() {
    const data = await fetchTrashedVideos()
    if (!data) redirect(ROUTES.loginFrom(ROUTES.trash))

    return (
        <main className="relative isolate mx-auto w-full max-w-7xl pb-24 pt-10 sm:pt-14">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <TrashList workspaceName={data.workspaceName} videos={data.videos} />
        </main>
    )
}
