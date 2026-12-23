import { AdminPageContent } from "./admin-page-content"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

export default function AdminPage() {
    return <AdminPageContent tab="videos" />
}
