import { RegisterForm } from "@/components/register-form"
import { getSiteSettings } from "@/lib/site-settings"

export const dynamic = "force-dynamic"

export default async function Register() {
    const settings = await getSiteSettings()

    return <RegisterForm requireVerification={settings.requireEmailVerification} />
}
