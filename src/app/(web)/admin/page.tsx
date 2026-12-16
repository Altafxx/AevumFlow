import { fetchAdminDirectory } from "@/app/action/admin"
import { AdminPanelV1 } from "@/components/admin/v1"
import { getSiteSettings } from "@/lib/site-settings"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Admin",
}

export default async function AdminPage() {
    const [directory, settings] = await Promise.all([
        fetchAdminDirectory(),
        getSiteSettings(),
    ])

    return (
        <AdminPanelV1
            directory={directory}
            requireEmailVerification={settings.requireEmailVerification}
            homeHoverPreview={settings.homeHoverPreview}
        />
    )
}
