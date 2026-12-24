import { AdminPageContent } from "./admin-page-content"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

/** Staff-only admin panel entry page defaulting to the Videos tab. */
export default function AdminPage() {
    return <AdminPageContent tab="videos" />
}
