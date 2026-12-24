"use client"

import { sendSmtpTest, setSmtpEnabled, updateSmtpSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { SettingsSection } from "@/components/settings-section"
import { useI18n } from "@/components/i18n-provider"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the Admin → Email SMTP configuration, enable/disable toggle, and test-email form backed by `updateSmtpSettings`, `setSmtpEnabled`, and `sendSmtpTest`. */
export function SmtpSettingsForm({
    host,
    port,
    secure,
    user,
    fromName,
    from,
    rejectUnauthorized,
    passwordSet,
    enabled,
}: {
    host: string
    port: number
    secure: boolean
    user: string
    fromName: string
    from: string
    rejectUnauthorized: boolean
    passwordSet: boolean
    enabled: boolean
}) {
    const { t } = useI18n()
    const router = useRouter()
    const [smtpHost, setSmtpHost] = useState(host)
    const [smtpPort, setSmtpPort] = useState(String(port))
    const [smtpSecure, setSmtpSecure] = useState(secure)
    const [smtpUser, setSmtpUser] = useState(user)
    const [smtpPassword, setSmtpPassword] = useState("")
    const [smtpFromName, setSmtpFromName] = useState(fromName)
    const [smtpFrom, setSmtpFrom] = useState(from)
    const [tlsRejectUnauthorized, setTlsRejectUnauthorized] = useState(rejectUnauthorized)
    const [hasPassword, setHasPassword] = useState(passwordSet)
    const [recipient, setRecipient] = useState("")
    const [smtpEnabled, setSmtpEnabledState] = useState(enabled)
    const [prevEnabled, setPrevEnabled] = useState(enabled)

    if (enabled !== prevEnabled) {
        setPrevEnabled(enabled)
        setSmtpEnabledState(enabled)
    }
    const [isSaving, setIsSaving] = useState(false)
    const [isTesting, setIsTesting] = useState(false)
    const [isToggling, setIsToggling] = useState(false)

    const fields = () => ({
        host: smtpHost,
        port: Number(smtpPort),
        secure: smtpSecure,
        user: smtpUser,
        password: smtpPassword,
        fromName: smtpFromName,
        from: smtpFrom,
        rejectUnauthorized: tlsRejectUnauthorized,
    })

    const onEnabled = async (next: boolean) => {
        const previous = smtpEnabled
        setSmtpEnabledState(next)
        setIsToggling(true)
        try {
            const result = await setSmtpEnabled(next)
            if ("error" in result && result.error) {
                setSmtpEnabledState(previous)
                toast.error(result.error)
                return
            }
            toast.success(next ? t("admin.smtp.enabled") : t("admin.smtp.disabled"))
            router.refresh()
        } catch {
            setSmtpEnabledState(previous)
            toast.error(t("admin.smtp.toggleFailed"))
        } finally {
            setIsToggling(false)
        }
    }

    const onSave = async () => {
        try {
            setIsSaving(true)
            const result = await updateSmtpSettings(fields())
            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }
            setSmtpPassword("")
            setHasPassword(true)
            toast.success(t("admin.smtp.saved"))
        } catch {
            toast.error(t("admin.smtp.saveFailed"))
        } finally {
            setIsSaving(false)
        }
    }

    const onTest = async () => {
        try {
            setIsTesting(true)
            const result = await sendSmtpTest({ ...fields(), to: recipient })
            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }
            toast.success(t("admin.smtp.testSent", { email: recipient.trim() }))
        } catch {
            toast.error(t("admin.smtp.testFailed"))
        } finally {
            setIsTesting(false)
        }
    }

    return (
        <div>
            <SettingsSection
                title={t("admin.smtp.title")}
                description={t("admin.smtp.description")}
            >
            <div className="space-y-6">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="smtp-enabled">{t("admin.smtp.enable")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("admin.smtp.enableHint")}
                    </p>
                </div>
                <Switch
                    id="smtp-enabled"
                    checked={smtpEnabled}
                    onCheckedChange={(next) => void onEnabled(next)}
                    disabled={isToggling || isSaving || isTesting}
                />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="smtp-host">{t("admin.smtp.host")}</Label>
                    <Input
                        id="smtp-host"
                        value={smtpHost}
                        onChange={(event) => setSmtpHost(event.target.value)}
                        placeholder="smtp.example.com"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-port">{t("admin.smtp.port")}</Label>
                    <Input
                        id="smtp-port"
                        inputMode="numeric"
                        value={smtpPort}
                        onChange={(event) => setSmtpPort(event.target.value)}
                        placeholder="587"
                    />
                </div>
                <div className="flex items-center justify-between gap-4 pt-6">
                    <Label htmlFor="smtp-secure">{t("admin.smtp.implicitTls")}</Label>
                    <Switch id="smtp-secure" checked={smtpSecure} onCheckedChange={setSmtpSecure} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-user">{t("admin.smtp.username")}</Label>
                    <Input
                        id="smtp-user"
                        value={smtpUser}
                        onChange={(event) => setSmtpUser(event.target.value)}
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-password">{t("admin.smtp.password")}</Label>
                    <Input
                        id="smtp-password"
                        type="password"
                        value={smtpPassword}
                        onChange={(event) => setSmtpPassword(event.target.value)}
                        placeholder={hasPassword ? t("admin.smtp.passwordSaved") : t("admin.smtp.passwordPlaceholder")}
                        autoComplete="new-password"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from-name">{t("admin.smtp.fromName")}</Label>
                    <Input
                        id="smtp-from-name"
                        value={smtpFromName}
                        onChange={(event) => setSmtpFromName(event.target.value)}
                        placeholder="AevumFlow"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from">{t("admin.smtp.from")}</Label>
                    <Input
                        id="smtp-from"
                        type="email"
                        value={smtpFrom}
                        onChange={(event) => setSmtpFrom(event.target.value)}
                        placeholder="noreply@example.com"
                        autoComplete="off"
                    />
                </div>
                <div className="flex items-center justify-between gap-4 sm:col-span-2">
                    <div className="space-y-1">
                        <Label htmlFor="smtp-tls">{t("admin.smtp.rejectInvalid")}</Label>
                        <p className="text-sm text-muted-foreground">
                            {t("admin.smtp.rejectInvalidHint")}
                        </p>
                    </div>
                    <Switch
                        id="smtp-tls"
                        checked={tlsRejectUnauthorized}
                        onCheckedChange={setTlsRejectUnauthorized}
                    />
                </div>
            </div>

            <p className="text-sm text-muted-foreground">
                {t("admin.smtp.portNote")}
            </p>

            <div>
                <Button type="button" onClick={onSave} disabled={isSaving || isTesting || isToggling}>
                    {isSaving ? t("common.saving") : t("admin.smtp.save")}
                </Button>
            </div>
            </div>
            </SettingsSection>

            <SettingsSection
                title={t("admin.smtp.testTitle")}
                description={smtpEnabled
                    ? t("admin.smtp.testDescription")
                    : t("admin.smtp.testDescriptionOff")}
            >
            <div className="space-y-2">
                <Label htmlFor="smtp-test-to">{t("admin.smtp.sendTo")}</Label>
                <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                        id="smtp-test-to"
                        type="email"
                        value={recipient}
                        onChange={(event) => setRecipient(event.target.value)}
                        placeholder="you@example.com"
                        autoComplete="off"
                    />
                    <Button type="button" variant="outline" onClick={onTest} disabled={!smtpEnabled || isTesting || isSaving || isToggling}>
                        {isTesting ? t("common.sending") : t("admin.smtp.sendTest")}
                    </Button>
                </div>
            </div>
            </SettingsSection>
        </div>
    )
}
