"use client"

import { saveAccountProfileDetails } from "@/app/action/account"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { AvatarUploader } from "@/components/avatar-uploader"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AccountSettingsView } from "@/lib/account-settings"
import { userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { LoaderPinwheel } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the profile section with the avatar uploader and the name and date-of-birth fields, saving them through `apply`. */
export function ProfileSection({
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
    const [firstName, setFirstName] = useState(initial.firstName)
    const [middleName, setMiddleName] = useState(initial.middleName)
    const [lastName, setLastName] = useState(initial.lastName)
    const [dateOfBirth, setDateOfBirth] = useState(initial.dateOfBirth)

    return (
        <SettingsSection title={t("settings.profile.title")} description={t("settings.profile.description")}>
            <div className="space-y-5">
                <AvatarUploader
                    name={settings.name}
                    username={settings.username}
                    initialImage={settings.image}
                    size="lg"
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                        <Label htmlFor="account-first-name">{t("settings.profile.firstName")}</Label>
                        <Input id="account-first-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={40} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="account-middle-name">{t("settings.profile.middleName")} <span className="font-normal text-muted-foreground">{t("settings.profile.optional")}</span></Label>
                        <Input id="account-middle-name" value={middleName} onChange={(event) => setMiddleName(event.target.value)} maxLength={40} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="account-last-name">{t("settings.profile.lastName")}</Label>
                        <Input id="account-last-name" value={lastName} onChange={(event) => setLastName(event.target.value)} maxLength={40} />
                    </div>
                </div>
                <div className="space-y-2 sm:max-w-[calc((100%-2rem)/3)]">
                    <Label htmlFor="account-dob">{t("settings.profile.dateOfBirth")}</Label>
                    <Input
                        id="account-dob"
                        type="date"
                        value={dateOfBirth}
                        onChange={(event) => setDateOfBirth(event.target.value)}
                        max={new Date().toISOString().slice(0, 10)}
                        suppressHydrationWarning
                    />
                </div>
                <Button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                        const parsed = userProfileDetailsSchema.safeParse({ firstName, middleName, lastName, dateOfBirth })
                        if (!parsed.success) {
                            toast.error(zodError(parsed.error, locale))
                            return
                        }
                        apply("profile", () => saveAccountProfileDetails(parsed.data), t("settings.profile.saved"))
                    }}
                >
                    {busy === "profile" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                    {t("settings.profile.save")}
                </Button>
            </div>
        </SettingsSection>
    )
}
