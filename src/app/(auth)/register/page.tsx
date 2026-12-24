import { RegisterForm } from "@/components/register-form"
import { getSiteSettings } from "@/lib/site-settings"
import { mailDeliveryAvailable } from "@/lib/smtp"

export const dynamic = "force-dynamic"

/** Registration page for creating a new account, passing email-verification and SMTP availability settings to the form. */
export default async function Register() {
    const [settings, mailEnabled] = await Promise.all([
        getSiteSettings(),
        mailDeliveryAvailable(),
    ])

    return <RegisterForm requireVerification={settings.requireEmailVerification} mailEnabled={mailEnabled} />
}
