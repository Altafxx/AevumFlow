import { hasSuperAdmin } from "@/lib/setup"
import { redirect } from "next/navigation"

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
