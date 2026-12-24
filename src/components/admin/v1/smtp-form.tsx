"use client"

import { sendSmtpTest, setSmtpEnabled, updateSmtpSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { SettingsSection } from "@/components/settings-section"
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
            toast.success(next ? "SMTP enabled" : "SMTP disabled")
            router.refresh()
        } catch {
            setSmtpEnabledState(previous)
            toast.error("Could not change SMTP")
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
            toast.success("SMTP settings saved")
        } catch {
            toast.error("Could not save the SMTP settings")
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
            toast.success(`Test email sent to ${recipient.trim()}`)
        } catch {
            toast.error("Could not send the test email")
        } finally {
            setIsTesting(false)
        }
    }

    return (
        <div>
            <SettingsSection
                title="Email"
                description="The mail server for sign-in links, codes, and verification. Email name is what recipients see, and From is the address. The password isn't shown after it's saved."
            >
            <div className="space-y-6">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="smtp-enabled">Enable SMTP</Label>
                    <p className="text-sm text-muted-foreground">
                        Turn this off to stop forgot password, verification emails, account-change codes, and test email. The saved server details stay in place.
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
                    <Label htmlFor="smtp-host">Host</Label>
                    <Input
                        id="smtp-host"
                        value={smtpHost}
                        onChange={(event) => setSmtpHost(event.target.value)}
                        placeholder="smtp.example.com"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-port">Port</Label>
                    <Input
                        id="smtp-port"
                        inputMode="numeric"
                        value={smtpPort}
                        onChange={(event) => setSmtpPort(event.target.value)}
                        placeholder="587"
                    />
                </div>
                <div className="flex items-center justify-between gap-4 pt-6">
                    <Label htmlFor="smtp-secure">Implicit TLS</Label>
                    <Switch id="smtp-secure" checked={smtpSecure} onCheckedChange={setSmtpSecure} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-user">Username</Label>
                    <Input
                        id="smtp-user"
                        value={smtpUser}
                        onChange={(event) => setSmtpUser(event.target.value)}
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-password">Password</Label>
                    <Input
                        id="smtp-password"
                        type="password"
                        value={smtpPassword}
                        onChange={(event) => setSmtpPassword(event.target.value)}
                        placeholder={hasPassword ? "Saved. Leave blank to keep it." : "SMTP password"}
                        autoComplete="new-password"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from-name">Email name</Label>
                    <Input
                        id="smtp-from-name"
                        value={smtpFromName}
                        onChange={(event) => setSmtpFromName(event.target.value)}
                        placeholder="AevumFlow"
                        autoComplete="off"
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="smtp-from">From</Label>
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
                        <Label htmlFor="smtp-tls">Reject invalid certificates</Label>
                        <p className="text-sm text-muted-foreground">
                            Turn this off only for a server with a private certificate.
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
                Port 465 uses implicit TLS. Port 587 leaves that switch off and upgrades with STARTTLS.
                Saved values replace the SMTP environment variables.
            </p>

            <div>
                <Button type="button" onClick={onSave} disabled={isSaving || isTesting || isToggling}>
                    {isSaving ? "Saving…" : "Save SMTP"}
                </Button>
            </div>
            </div>
            </SettingsSection>

            <SettingsSection
                title="Test email"
                description={smtpEnabled
                    ? "Sends one message with the fields above, including the saved password if the field is blank."
                    : "Turn SMTP on before sending a test email."}
            >
            <div className="space-y-2">
                <Label htmlFor="smtp-test-to">Send to</Label>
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
                        {isTesting ? "Sending…" : "Send test email"}
                    </Button>
                </div>
            </div>
            </SettingsSection>
        </div>
    )
}
