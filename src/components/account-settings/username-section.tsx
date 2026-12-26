"use client"

import { saveAccountUsername } from "@/app/action/account"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AccountSettingsView } from "@/lib/account-settings"
import { usernameSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { LoaderPinwheel } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the username section, locking the field until the next allowed change and saving a validated lowercase username. */
export function UsernameSection({
    initial,
    settings,
    busy,
    apply,
}: {
    initial: AccountSettingsView
    settings: AccountSettingsView
    busy: string | null
    apply: ApplyAccountAction
}) {
    const { locale, t } = useI18n()
    const [username, setUsername] = useState(initial.username)

    return (
        <SettingsSection
            title={t("settings.username.title")}
            description={t("settings.username.description")}
        >
            <div className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="account-username">{t("settings.username.label")}</Label>
                    <div className="flex items-center rounded-md border bg-transparent shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[:disabled]:opacity-50">
                        <span aria-hidden className="pl-3 text-sm text-muted-foreground">@</span>
                        <Input
                            id="account-username"
                            value={username}
                            onChange={(event) => setUsername(event.target.value.toLowerCase())}
                            maxLength={36}
                            disabled={busy !== null || settings.usernameNextChangeAt !== null}
                            className="border-0 pl-1 shadow-none focus-visible:ring-0 disabled:opacity-100"
                        />
                    </div>
                    {settings.usernameNextChangeAt ? (
                        <p className="text-xs text-muted-foreground">
                            {t("settings.username.nextChange", { date: new Date(settings.usernameNextChangeAt).toLocaleString(locale) })}
                        </p>
                    ) : null}
                </div>
                <Button
                    type="button"
                    disabled={busy !== null || settings.usernameNextChangeAt !== null || username.trim().toLowerCase() === settings.username}
                    onClick={() => {
                        const parsed = usernameSchema.safeParse(username)
                        if (!parsed.success) {
                            toast.error(zodError(parsed.error, locale))
                            return
                        }
                        apply("username", () => saveAccountUsername(parsed.data), t("settings.username.saved"))
                    }}
                >
                    {busy === "username" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                    {t("settings.username.save")}
                </Button>
            </div>
        </SettingsSection>
    )
}
