import type { Metadata } from "next"
import { getServerTranslations } from "@/lib/i18n/server"
import { AdminPageContent } from "./admin-page-content"

export const dynamic = "force-dynamic"

/** Builds the localized page title for the admin panel. */
export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations()
    return { title: t("admin.metaTitle") }
}

/** Staff-only admin panel entry page defaulting to the Videos tab. */
export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    return <AdminPageContent tab="videos" searchParams={await searchParams} />
}
