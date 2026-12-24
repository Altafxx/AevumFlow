import { fetchFoldersWithStats } from "@/app/action/folder";
import { FoldersPage } from "@/components/folders/folders-page";

/** Folders page: the server loads the signed-in user's folders for the first paint, then the interactive page takes over. */
export default async function Folders() {
    const initial = await fetchFoldersWithStats();
    return <FoldersPage initial={initial} />;
}
