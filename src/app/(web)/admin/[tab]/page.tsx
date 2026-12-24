import { notFound } from "next/navigation"
import { isAdminTab } from "@/lib/routes"
import { AdminPageContent } from "../admin-page-content"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

/** Staff-only deep-linked admin tab page (`/admin/[tab]`); returns 404 for unknown tab slugs. */
export default async function AdminTabPage({
    params,
}: {
    params: Promise<{ tab: string }>
}) {
    const { tab } = await params
    if (!isAdminTab(tab)) notFound()
    return <AdminPageContent tab={tab} />
}
