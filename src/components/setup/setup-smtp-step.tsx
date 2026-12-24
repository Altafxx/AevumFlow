"use client"

import { useI18n } from "@/components/i18n-provider"
import type { SetupSmtpValues } from "@/components/setup/setup-helpers"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

/** Renders the setup wizard's SMTP step: server, credentials, sender, TLS fields, and a test-email recipient with a send button. */
export function SetupSmtpStep({
    values,
    onChange,
    passwordSet,
    recipient,
    onRecipientChange,
    onTest,
    isTesting,
    testDisabled,
}: {
    values: SetupSmtpValues
    onChange: (patch: Partial<SetupSmtpValues>) => void
    passwordSet: boolean
    recipient: string
    onRecipientChange: (value: string) => void
    onTest: () => void
    isTesting: boolean
    testDisabled: boolean
}) {
    const { t } = useI18n()
    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="smtp-host">{t("auth.setup.host")}</Label>
                    <Input
                        id="smtp-host"
                        value={values.host}
                        onChange={(event) => onChange({ host: event.target.value })}
                        placeholder="smtp.example.com"
                        autoComplete="off"
                        required
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-port">{t("auth.setup.port")}</Label>
                    <Input
                        id="smtp-port"
                        inputMode="numeric"
                        value={values.port}
                        onChange={(event) => onChange({ port: event.target.value })}
                        placeholder="587"
                        required
                    />
                </div>
                <div className="flex items-center justify-between gap-4 sm:pt-6">
                    <Label htmlFor="smtp-secure">{t("auth.setup.implicitTls")}</Label>
                    <Switch id="smtp-secure" checked={values.secure} onCheckedChange={(secure) => onChange({ secure })} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-user">{t("auth.setup.username")}</Label>
                    <Input
                        id="smtp-user"
                        value={values.user}
                        onChange={(event) => onChange({ user: event.target.value })}
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-password">{t("auth.password")}</Label>
                    <Input
                        id="smtp-password"
                        type="password"
                        value={values.password}
                        onChange={(event) => onChange({ password: event.target.value })}
                        placeholder={passwordSet ? t("auth.setup.smtpPasswordSet") : t("auth.setup.smtpPassword")}
                        autoComplete="new-password"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from-name">{t("auth.setup.emailName")}</Label>
                    <Input
                        id="smtp-from-name"
                        value={values.fromName}
                        onChange={(event) => onChange({ fromName: event.target.value })}
                        placeholder="AevumFlow"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from">{t("auth.setup.from")}</Label>
                    <Input
                        id="smtp-from"
                        type="email"
                        value={values.from}
                        onChange={(event) => onChange({ from: event.target.value })}
                        placeholder="noreply@example.com"
                        autoComplete="off"
                        required
                    />
                </div>
                <div className="flex items-center justify-between gap-4 sm:col-span-2">
                    <div className="space-y-1">
                        <Label htmlFor="smtp-tls">{t("auth.setup.rejectInvalid")}</Label>
                        <p className="text-sm text-muted-foreground">
                            {t("auth.setup.rejectInvalidHint")}
                        </p>
                    </div>
                    <Switch
                        id="smtp-tls"
                        checked={values.rejectUnauthorized}
                        onCheckedChange={(rejectUnauthorized) => onChange({ rejectUnauthorized })}
                    />
                </div>
            </div>
            <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row">
                <Input
                    id="smtp-test-to"
                    type="email"
                    value={recipient}
                    onChange={(event) => onRecipientChange(event.target.value)}
                    placeholder={t("auth.setup.testRecipient")}
                    autoComplete="off"
                    aria-label={t("auth.setup.testRecipient")}
                />
                <Button type="button" variant="outline" onClick={onTest} disabled={testDisabled}>
                    {isTesting ? t("auth.sendingDots") : t("auth.setup.sendTest")}
                </Button>
            </div>
        </>
    )
}
