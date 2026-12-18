import { hasSuperAdmin } from "@/lib/setup"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function AuthLayout({
    children,
}: Readonly<{
    children: React.ReactNode
}>) {
    if (!(await hasSuperAdmin())) {
        redirect("/setup")
    }

    return children
}
