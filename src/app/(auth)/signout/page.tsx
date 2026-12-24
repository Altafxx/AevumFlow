import { AuthShell } from "@/components/auth-shell"
import { SignOutForm } from "@/components/signout-form"
import { authOptions } from "@/lib/auth-options"
import { ROUTES } from "@/lib/routes"
import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

/** Sign-out confirmation page for authenticated users; redirects signed-out visitors to `/login`. */
export default async function SignOutPage() {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
        redirect(ROUTES.login)
    }

    return (
        <AuthShell caption="Your videos keep streaming while you're away." progress={100}>
            <SignOutForm
                name={session.user.name}
                username={session.user.username}
                email={session.user.email}
                image={session.user.image}
            />
        </AuthShell>
    )
}
