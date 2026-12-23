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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Mail, ShieldCheck, Smartphone } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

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
            toast.error("Could not start authenticator setup")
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
            toast.success("Authenticator app 2FA enabled")
        } catch {
            toast.error("Could not verify authenticator code")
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
            toast.success("Email 2FA enabled")
        } catch {
            toast.error("Could not enable email 2FA")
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
                toast.success("Authenticator app 2FA disabled")
            } else {
                setEmail2faEnabled(false)
                toast.success("Email 2FA disabled")
            }
            setDisabling(null)
            setDisablePassword("")
        } catch {
            toast.error("Could not disable 2FA")
        } finally {
            setBusy(null)
        }
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    Two-factor authentication
                </CardTitle>
                <CardDescription>
                    Add an extra layer of security when signing in with an authenticator app, email codes, or both.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                {/* Authenticator app (TOTP) */}
                <div className="space-y-4 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <Smartphone className="mt-0.5 h-5 w-5 text-muted-foreground" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="font-medium">Authenticator app</p>
                                    {totpEnabled ? <Badge variant="secondary">Enabled</Badge> : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    Use Google Authenticator, Authy, 1Password, or any TOTP app.
                                </p>
                            </div>
                        </div>
                        <Switch
                            aria-label="Enable authenticator app 2FA"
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
                                Scan this QR code with your authenticator app, or enter the key manually, then enter the 6-digit code below.
                            </p>
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={setup.qrDataUrl}
                                    alt="Authenticator QR code"
                                    className="h-44 w-44 rounded-md border bg-white p-2"
                                />
                                <div className="space-y-3">
                                    <div className="space-y-1">
                                        <Label>Manual setup key</Label>
                                        <code className="block rounded bg-muted px-2.5 py-1.5 text-xs font-mono break-all">
                                            {setup.secret}
                                        </code>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="totp-verify-code">6-digit verification code</Label>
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
                                                {busy === "confirm-totp" ? "Verifying…" : "Verify & enable"}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={busy !== null}
                                                onClick={() => setSetup(null)}
                                            >
                                                Cancel
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>

                {/* Email 2FA */}
                <div className="space-y-3 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <Mail className="mt-0.5 h-5 w-5 text-muted-foreground" />
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="font-medium">Email code</p>
                                    {email2faEnabled ? <Badge variant="secondary">Enabled</Badge> : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    Receive a 6-digit sign-in code by email each time you sign in.
                                </p>
                                {!smtpAvailable && !email2faEnabled ? (
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        SMTP email delivery is currently turned off by the site administrator.
                                    </p>
                                ) : null}
                            </div>
                        </div>
                        <Switch
                            aria-label="Enable email 2FA"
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

                {disabling ? (
                    <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                        <p className="text-sm font-medium">
                            Disable {disabling === "totp" ? "authenticator app" : "email"} 2FA?
                        </p>
                        {hasPassword ? (
                            <div className="space-y-1.5">
                                <Label htmlFor="disable-2fa-password">Current password</Label>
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
                                Confirm disable
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy !== null}
                                onClick={() => setDisabling(null)}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                ) : null}
            </CardContent>
        </Card>
    )
}
