"use client"

import {
    abandonPasswordReset,
    confirmPasswordCode,
    requestPasswordCode,
    savePasswordAfterCode,
    savePasswordWithCurrent,
} from "@/app/action/account"
import { CodeField } from "@/components/account-settings/code-field"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AccountSettingsView } from "@/lib/account-settings"
import { passwordChangeSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { LoaderPinwheel } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the password section: the emailed-code reset flow when codes are required and an email exists, otherwise a direct change with the current password. */
export function PasswordSection({
    settings,
    busy,
    apply,
}: {
    settings: AccountSettingsView
    busy: string | null
    apply: ApplyAccountAction
}) {
    const { locale, t } = useI18n()
    const [currentPassword, setCurrentPassword] = useState("")
    const [password, setPassword] = useState("")
    const [confirmation, setConfirmation] = useState("")
    const [passwordCode, setPasswordCode] = useState("")

    const passwordCodes = settings.passwordCodeRequired && Boolean(settings.email)

    return (
        <SettingsSection
            title={t("settings.password.title")}
            description={passwordCodes
                ? t("settings.password.withCode")
                : t("settings.password.direct")}
        >
            <div className="space-y-4">
                {passwordCodes && settings.passwordStep === "idle" ? (
                    <Button
                        type="button"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => apply("password-send", () => requestPasswordCode(), t("settings.password.codeSent"))}
                    >
                        {busy === "password-send" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                        {t("settings.sendCode")}
                    </Button>
                ) : null}

                {passwordCodes && settings.passwordStep === "verify-code" ? (
                    <>
                        <CodeField id="password-code" value={passwordCode} onChange={setPasswordCode} />
                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => apply("password-verify", async () => {
                                    const result = await confirmPasswordCode(passwordCode)
                                    if (!("error" in result)) setPasswordCode("")
                                    return result
                                }, t("settings.password.codeConfirmed"))}
                            >
                                {busy === "password-verify" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                {t("settings.verifyCode")}
                            </Button>
                            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("password-send", () => requestPasswordCode(), t("settings.codeSent"))}>
                                {t("settings.sendAgain")}
                            </Button>
                            <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("password-cancel", () => abandonPasswordReset(), t("settings.password.cancelled"))}>
                                {t("common.cancel")}
                            </Button>
                        </div>
                    </>
                ) : null}

                {passwordCodes && settings.passwordStep === "choose-password" ? (
                    <>
                        <div className="space-y-2">
                            <Label htmlFor="new-password">{t("settings.password.new")}</Label>
                            <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirm-password">{t("settings.password.confirm")}</Label>
                            <Input id="confirm-password" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
                                    if (!parsed.success) {
                                        toast.error(zodError(parsed.error, locale))
                                        return
                                    }
                                    apply("password-save", async () => {
                                        const result = await savePasswordAfterCode(parsed.data.password, parsed.data.confirmation)
                                        if (!("error" in result)) {
                                            setPassword("")
                                            setConfirmation("")
                                        }
                                        return result
                                    }, t("settings.password.saved"))
                                }}
                            >
                                {busy === "password-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                {t("settings.password.save")}
                            </Button>
                            <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("password-cancel", () => abandonPasswordReset(), t("settings.password.cancelled"))}>
                                {t("common.cancel")}
                            </Button>
                        </div>
                    </>
                ) : null}

                {!passwordCodes ? (
                    <>
                        {settings.hasPassword ? (
                            <div className="space-y-2">
                                <Label htmlFor="current-password">{t("settings.currentPassword")}</Label>
                                <Input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
                            </div>
                        ) : null}
                        <div className="space-y-2">
                            <Label htmlFor="direct-password">{t("settings.password.new")}</Label>
                            <Input id="direct-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="direct-confirm">{t("settings.password.confirm")}</Label>
                            <Input id="direct-confirm" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                        </div>
                        <Button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => {
                                const parsed = passwordChangeSchema.safeParse({ password, confirmation })
                                if (!parsed.success) {
                                    toast.error(zodError(parsed.error, locale))
                                    return
                                }
                                apply("password-save", async () => {
                                    const result = await savePasswordWithCurrent(currentPassword, parsed.data.password, parsed.data.confirmation)
                                    if (!("error" in result)) {
                                        setCurrentPassword("")
                                        setPassword("")
                                        setConfirmation("")
                                    }
                                    return result
                                }, t("settings.password.saved"))
                            }}
                        >
                            {busy === "password-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                            {t("settings.password.save")}
                        </Button>
                    </>
                ) : null}
            </div>
        </SettingsSection>
    )
}
