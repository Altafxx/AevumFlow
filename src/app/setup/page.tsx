import { SetupForm } from "@/components/setup-form"
import { hasSuperAdmin } from "@/lib/setup"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Setup",
}

export default async function SetupPage() {
    if (await hasSuperAdmin()) {
        redirect("/")
    }

    return (
        <main className="flex min-h-screen items-center justify-center p-6">
            <SetupForm />
        </main>
    )
}
