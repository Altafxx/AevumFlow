"use client"

import { sendSmtpTest, updateSmtpSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useState } from "react"
import { toast } from "sonner"

export function SmtpSettingsForm({
    host,
    port,
    secure,
    user,
    from,
    rejectUnauthorized,
    passwordSet,
}: {
    host: string
    port: number
    secure: boolean
    user: string
    from: string
    rejectUnauthorized: boolean
    passwordSet: boolean
}) {
    const [smtpHost, setSmtpHost] = useState(host)
    const [smtpPort, setSmtpPort] = useState(String(port))
    const [smtpSecure, setSmtpSecure] = useState(secure)
    const [smtpUser, setSmtpUser] = useState(user)
    const [smtpPassword, setSmtpPassword] = useState("")
    const [smtpFrom, setSmtpFrom] = useState(from)
    const [tlsRejectUnauthorized, setTlsRejectUnauthorized] = useState(rejectUnauthorized)
    const [hasPassword, setHasPassword] = useState(passwordSet)
    const [recipient, setRecipient] = useState("")
    const [isSaving, setIsSaving] = useState(false)
    const [isTesting, setIsTesting] = useState(false)

    const fields = () => ({
        host: smtpHost,
        port: Number(smtpPort),
        secure: smtpSecure,
        user: smtpUser,
        password: smtpPassword,
        from: smtpFrom,
        rejectUnauthorized: tlsRejectUnauthorized,
    })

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
        <div className="flex flex-col gap-6">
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
                <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="smtp-from">From</Label>
                    <Input
                        id="smtp-from"
                        value={smtpFrom}
                        onChange={(event) => setSmtpFrom(event.target.value)}
                        placeholder="AevumFlow <noreply@example.com>"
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
                <Button type="button" onClick={onSave} disabled={isSaving || isTesting}>
                    {isSaving ? "Saving..." : "Save SMTP"}
                </Button>
            </div>

            <div className="space-y-3 border-t pt-6">
                <div className="space-y-1">
                    <Label htmlFor="smtp-test-to">Send a test email</Label>
                    <p className="text-sm text-muted-foreground">
                        Uses the fields above, including a saved password if this one is blank.
                    </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                        id="smtp-test-to"
                        type="email"
                        value={recipient}
                        onChange={(event) => setRecipient(event.target.value)}
                        placeholder="you@example.com"
                        autoComplete="off"
                    />
                    <Button type="button" variant="outline" onClick={onTest} disabled={isTesting || isSaving}>
                        {isTesting ? "Sending..." : "Send test email"}
                    </Button>
                </div>
            </div>
        </div>
    )
}
