import { fetchAdminDirectory } from "@/app/action/admin"
import { AdminPanelV1 } from "@/components/admin/v1"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

export default async function AdminPage() {
    const directory = await fetchAdminDirectory()

    return <AdminPanelV1 directory={directory} />
}
