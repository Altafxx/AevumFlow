"use client"

import type { AccountSettingsView } from "@/lib/account-settings"
import { EmailSection } from "@/components/account-settings/email-section"
import { PasswordSection } from "@/components/account-settings/password-section"
import { PrivacySection } from "@/components/account-settings/privacy-section"
import { ProfileSection } from "@/components/account-settings/profile-section"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { UsernameSection } from "@/components/account-settings/username-section"
import { TwoFactorSettings } from "@/components/two-factor-settings"
import { SessionListSettings } from "@/components/session-list-settings"
import { useI18n } from "@/components/i18n-provider"
import { useSession } from "next-auth/react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the `/settings` account management page for profile details, username, email, password, 2FA, privacy, and active sessions. */
export function AccountSettings({ initial }: { initial: AccountSettingsView }) {
    const { t } = useI18n()
    const { update } = useSession()
    const [settings, setSettings] = useState(initial)
    const [busy, setBusy] = useState<string | null>(null)

    /** Runs an account action under a busy key, applies returned settings, refreshes the session on success, and toasts the outcome. */
    const apply: ApplyAccountAction = async (key, action, success) => {
        setBusy(key)
        try {
            const result = await action()
            if ("settings" in result && result.settings) setSettings(result.settings)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            await update()
            toast.success(success)
        } catch {
            toast.error(t("settings.updateFailed"))
        } finally {
            setBusy(null)
        }
    }

    return (
        <div>
            <header className="pb-8">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("settings.title")}</h1>
                <p className="mt-2 text-muted-foreground">{t("settings.subtitle")}</p>
            </header>

            <ProfileSection initial={initial} settings={settings} busy={busy} apply={apply} />

            <UsernameSection initial={initial} settings={settings} busy={busy} apply={apply} />

            <EmailSection settings={settings} busy={busy} apply={apply} />

            <PasswordSection settings={settings} busy={busy} apply={apply} />

            <TwoFactorSettings
                initialTotpEnabled={settings.totpEnabled}
                initialEmailTwoFactorEnabled={settings.emailTwoFactorEnabled}
                hasEmail={Boolean(settings.email)}
                hasPassword={settings.hasPassword}
                smtpAvailable={settings.smtpAvailable}
            />

            <PrivacySection settings={settings} busy={busy} apply={apply} />

            <SessionListSettings />
        </div>
    )
}
