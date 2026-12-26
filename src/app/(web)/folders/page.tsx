import type { Metadata } from "next";
import { fetchFoldersWithStats } from "@/app/action/folder";
import { FoldersPage } from "@/components/folders/folders-page";
import { getServerTranslations } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getServerTranslations();
    return { title: `${t("menu.folders")} · AevumFlow` };
}

/** Folders page: the server loads the signed-in user's folders for the first paint, then the interactive page takes over. */
export default async function Folders() {
    const initial = await fetchFoldersWithStats();
    return <FoldersPage initial={initial} />;
}
