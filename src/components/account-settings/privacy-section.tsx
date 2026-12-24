"use client"

import { saveAccountPrivacy } from "@/app/action/account"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { AccountSettingsView } from "@/lib/account-settings"

/** Renders the privacy section with the private-account switch, saving each toggle through `apply`. */
export function PrivacySection({
    settings,
    busy,
    apply,
}: {
    settings: AccountSettingsView
    busy: string | null
    apply: ApplyAccountAction
}) {
    const { t } = useI18n()
    return (
        <SettingsSection
            title={t("settings.privacy")}
            description={t("settings.privacy.description")}
        >
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="private-account">{t("settings.privateAccount")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("settings.privateAccount.hint", { username: settings.username })}
                    </p>
                </div>
                <Switch
                    id="private-account"
                    checked={settings.isPrivate}
                    disabled={busy !== null}
                    onCheckedChange={(checked) => {
                        apply(
                            "privacy",
                            () => saveAccountPrivacy(checked),
                            checked ? t("settings.privateAccount.on") : t("settings.privateAccount.off"),
                        )
                    }}
                />
            </div>
        </SettingsSection>
    )
}
