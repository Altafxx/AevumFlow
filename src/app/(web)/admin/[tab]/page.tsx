import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getServerTranslations } from "@/lib/i18n/server"
import { isAdminTab } from "@/lib/routes"
import { AdminPageContent } from "../admin-page-content"

export const dynamic = "force-dynamic"

/** Builds the localized page title for a deep-linked admin tab. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("admin.metaTitle") }
}

/** Staff-only deep-linked admin tab page (`/admin/[tab]`); returns 404 for unknown tab slugs. */
export default async function AdminTabPage({
    params,
    searchParams,
}: {
    params: Promise<{ tab: string }>
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const { tab } = await params
    if (!isAdminTab(tab)) notFound()
    return <AdminPageContent tab={tab} searchParams={await searchParams} />
}
