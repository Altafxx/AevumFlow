import { ROUTES } from "@/lib/routes"
import { hasSuperAdmin } from "@/lib/setup"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Layout for authentication routes that redirects to `/setup` until an initial super admin exists. */
export default async function AuthLayout({
    children,
}: Readonly<{
    children: React.ReactNode
}>) {
    if (!(await hasSuperAdmin())) {
        redirect(ROUTES.setup)
    }

    return children
}
