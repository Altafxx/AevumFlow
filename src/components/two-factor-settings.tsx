"use client"

import {
    startTotpSetup,
    turnOffEmailTwoFactor,
    turnOffTotp,
    turnOnEmailTwoFactor,
    verifyTotpSetup,
} from "@/app/action/account"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useI18n } from "@/components/i18n-provider"
import { Switch } from "@/components/ui/switch"
import { SettingsSection } from "@/components/settings-section"
import { Mail, Smartphone } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the two-factor authentication settings section on `/settings` for enrolling or disabling TOTP authenticator and email-code 2FA. */
export function TwoFactorSettings({
    initialTotpEnabled,
    initialEmailTwoFactorEnabled,
    hasEmail,
    hasPassword,
    smtpAvailable,
}: {
    initialTotpEnabled: boolean
    initialEmailTwoFactorEnabled: boolean
    hasEmail: boolean
    hasPassword: boolean
    smtpAvailable: boolean
}) {
    const { t } = useI18n()
    const [totpEnabled, setTotpEnabled] = useState(initialTotpEnabled)
    const [email2faEnabled, setEmail2faEnabled] = useState(initialEmailTwoFactorEnabled)
    const [busy, setBusy] = useState<string | null>(null)

    const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null)
    const [totpCode, setTotpCode] = useState("")

    const [disabling, setDisabling] = useState<"totp" | "email" | null>(null)
    const [disablePassword, setDisablePassword] = useState("")

    async function handleStartTotp() {
        try {
            setBusy("start-totp")
            const result = await startTotpSetup()
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setSetup({ secret: result.secret, qrDataUrl: result.qrDataUrl })
            setTotpCode("")
        } catch {
            toast.error(t("settings.twoFactor.startFailed"))
        } finally {
            setBusy(null)
        }
    }

    async function handleConfirmTotp() {
        try {
            setBusy("confirm-totp")
            const result = await verifyTotpSetup(totpCode)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setTotpEnabled(true)
            setSetup(null)
            setTotpCode("")
            toast.success(t("settings.twoFactor.appEnabled"))
        } catch {
            toast.error(t("settings.twoFactor.verifyFailed"))
        } finally {
            setBusy(null)
        }
    }

    async function handleEnableEmail() {
        try {
            setBusy("enable-email")
            const result = await turnOnEmailTwoFactor()
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setEmail2faEnabled(true)
            toast.success(t("settings.twoFactor.emailEnabled"))
        } catch {
            toast.error(t("settings.twoFactor.emailEnableFailed"))
        } finally {
            setBusy(null)
        }
    }

    async function handleDisableConfirm() {
        if (!disabling) return
        try {
            setBusy(`disable-${disabling}`)
            const result = disabling === "totp"
                ? await turnOffTotp(disablePassword)
                : await turnOffEmailTwoFactor(disablePassword)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            if (disabling === "totp") {
                setTotpEnabled(false)
                toast.success(t("settings.twoFactor.appDisabled"))
            } else {
                setEmail2faEnabled(false)
                toast.success(t("settings.twoFactor.emailDisabled"))
            }
            setDisabling(null)
            setDisablePassword("")
        } catch {
            toast.error(t("settings.twoFactor.disableFailed"))
        } finally {
            setBusy(null)
        }
    }

    return (
        <SettingsSection
            title={t("settings.twoFactor.title")}
            description={t("settings.twoFactor.description")}
        >
            <div className="divide-y rounded-lg border">
                <div className="space-y-4 p-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <Smartphone className="mt-0.5 h-5 w-5 text-muted-foreground" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="font-medium">{t("settings.twoFactor.app")}</p>
                                    {totpEnabled ? <Badge variant="secondary">{t("settings.twoFactor.enabled")}</Badge> : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    {t("settings.twoFactor.appHint")}
                                </p>
                            </div>
                        </div>
                        <Switch
                            aria-label={t("settings.twoFactor.appToggle")}
                            checked={totpEnabled || Boolean(setup)}
                            disabled={busy !== null}
                            onCheckedChange={(checked) => {
                                if (checked) {
                                    setDisabling(null)
                                    void handleStartTotp()
                                } else if (totpEnabled) {
                                    setDisabling("totp")
                                    setDisablePassword("")
                                } else {
                                    setSetup(null)
                                    setTotpCode("")
                                }
                            }}
                        />
                    </div>

                    {setup ? (
                        <div className="space-y-4 border-t pt-4">
                            <p className="text-sm text-muted-foreground">
                                {t("settings.twoFactor.scan")}
                            </p>
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={setup.qrDataUrl}
                                    alt={t("settings.twoFactor.qrAlt")}
                                    className="h-44 w-44 rounded-md border bg-white p-2"
                                />
                                <div className="space-y-3">
                                    <div className="space-y-1">
                                        <Label>{t("settings.twoFactor.manualKey")}</Label>
                                        <code className="block rounded bg-muted px-2.5 py-1.5 text-xs font-mono break-all">
                                            {setup.secret}
                                        </code>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="totp-verify-code">{t("settings.twoFactor.verifyCode")}</Label>
                                        <div className="flex items-center gap-2">
                                            <Input
                                                id="totp-verify-code"
                                                inputMode="numeric"
                                                autoComplete="one-time-code"
                                                maxLength={6}
                                                placeholder="123456"
                                                value={totpCode}
                                                onChange={(event) => setTotpCode(event.target.value)}
                                                className="w-36 font-mono tracking-widest"
                                            />
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={busy !== null || totpCode.trim().length < 6}
                                                onClick={() => void handleConfirmTotp()}
                                            >
                                                {busy === "confirm-totp" ? t("common.verifying") : t("settings.twoFactor.verifyEnable")}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={busy !== null}
                                                onClick={() => setSetup(null)}
                                            >
                                                {t("common.cancel")}
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>

                <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <Mail className="mt-0.5 h-5 w-5 text-muted-foreground" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="font-medium">{t("settings.twoFactor.email")}</p>
                                    {email2faEnabled ? <Badge variant="secondary">{t("settings.twoFactor.enabled")}</Badge> : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    {t("settings.twoFactor.emailHint")}
                                </p>
                                {!smtpAvailable && !email2faEnabled ? (
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {t("settings.twoFactor.smtpOff")}
                                    </p>
                                ) : null}
                            </div>
                        </div>
                        <Switch
                            aria-label={t("settings.twoFactor.emailToggle")}
                            checked={email2faEnabled}
                            disabled={busy !== null || (!email2faEnabled && (!hasEmail || !smtpAvailable))}
                            onCheckedChange={(checked) => {
                                if (checked) {
                                    setDisabling(null)
                                    void handleEnableEmail()
                                } else {
                                    setDisabling("email")
                                    setDisablePassword("")
                                }
                            }}
                        />
                    </div>
                </div>
            </div>

            {disabling ? (
                <div className="mt-4 space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                        <p className="text-sm font-medium">
                            {disabling === "totp" ? t("settings.twoFactor.disableApp") : t("settings.twoFactor.disableEmail")}
                        </p>
                        {hasPassword ? (
                            <div className="space-y-1.5">
                                <Label htmlFor="disable-2fa-password">{t("settings.currentPassword")}</Label>
                                <Input
                                    id="disable-2fa-password"
                                    type="password"
                                    autoComplete="current-password"
                                    value={disablePassword}
                                    onChange={(event) => setDisablePassword(event.target.value)}
                                />
                            </div>
                        ) : null}
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                disabled={busy !== null || (hasPassword && !disablePassword)}
                                onClick={() => void handleDisableConfirm()}
                            >
                                {t("settings.twoFactor.confirmDisable")}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy !== null}
                                onClick={() => setDisabling(null)}
                            >
                                {t("common.cancel")}
                            </Button>
                        </div>
                    </div>
                ) : null}
        </SettingsSection>
    )
}
