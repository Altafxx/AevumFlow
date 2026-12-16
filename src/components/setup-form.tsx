"use client"

import { createInitialAdmin, testSetupSmtp } from "@/app/action/setup"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { HOME_HOVER_OPTIONS, isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"

export function SetupForm({
    smtp,
    homeHoverPreview,
}: {
    smtp: {
        host: string
        port: number
        secure: boolean
        user: string
        from: string
        rejectUnauthorized: boolean
        passwordSet: boolean
    }
    homeHoverPreview: HomeHoverPreview
}) {
    const router = useRouter()
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [smtpHost, setSmtpHost] = useState(smtp.host)
    const [smtpPort, setSmtpPort] = useState(String(smtp.port))
    const [smtpSecure, setSmtpSecure] = useState(smtp.secure)
    const [smtpUser, setSmtpUser] = useState(smtp.user)
    const [smtpPassword, setSmtpPassword] = useState("")
    const [smtpFrom, setSmtpFrom] = useState(smtp.from)
    const [tlsRejectUnauthorized, setTlsRejectUnauthorized] = useState(smtp.rejectUnauthorized)
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [recipient, setRecipient] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [isTesting, setIsTesting] = useState(false)

    const selectedHover = HOME_HOVER_OPTIONS.find((option) => option.value === hoverPreview)

    const smtpInput = () => ({
        host: smtpHost,
        port: Number(smtpPort),
        secure: smtpSecure,
        user: smtpUser,
        password: smtpPassword,
        from: smtpFrom,
        rejectUnauthorized: tlsRejectUnauthorized,
    })

    const onTest = async () => {
        try {
            setIsTesting(true)
            const result = await testSetupSmtp({ ...smtpInput(), to: recipient })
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

    const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        if (password !== confirmPassword) {
            toast.error("Passwords do not match")
            return
        }

        try {
            setIsSubmitting(true)
            const result = await createInitialAdmin({
                email,
                password,
                homeHoverPreview: hoverPreview,
                smtp: smtpInput(),
            })

            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }

            toast.success("Setup complete")
            router.push("/admin/login")
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not finish setup")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Card className="w-full max-w-2xl">
            <CardHeader>
                <CardTitle>Set up AevumFlow</CardTitle>
                <CardDescription>
                    Create the super admin, confirm how mail is sent, and choose what a video thumbnail does on hover.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={onSubmit} className="flex flex-col gap-8">
                    <section className="flex flex-col gap-4">
                        <div className="space-y-1">
                            <h2 className="text-sm font-medium">Admin account</h2>
                            <p className="text-sm text-muted-foreground">
                                This account is created already verified, so you can sign in before mail is working.
                            </p>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                autoComplete="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                required
                            />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="password">Password</Label>
                                <Input
                                    id="password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    required
                                    minLength={8}
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="confirm-password">Confirm password</Label>
                                <Input
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                    </section>

                    <section className="flex flex-col gap-4 border-t pt-8">
                        <div className="space-y-1">
                            <h2 className="text-sm font-medium">Email (SMTP)</h2>
                            <p className="text-sm text-muted-foreground">
                                Values already set in the server environment are filled in here. The password is not shown.
                                Send a test before finishing. Nothing is saved until you complete setup.
                            </p>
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
                                    required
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
                                    required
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
                                    placeholder={smtp.passwordSet ? "Already set on the server. Leave blank to keep it." : "SMTP password"}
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
                                    required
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
                        <div className="flex flex-col gap-3 sm:flex-row">
                            <Input
                                id="smtp-test-to"
                                type="email"
                                value={recipient}
                                onChange={(event) => setRecipient(event.target.value)}
                                placeholder="Test recipient"
                                autoComplete="off"
                                aria-label="Test recipient"
                            />
                            <Button type="button" variant="outline" onClick={onTest} disabled={isTesting || isSubmitting}>
                                {isTesting ? "Sending..." : "Send test email"}
                            </Button>
                        </div>
                    </section>

                    <section className="flex flex-col gap-4 border-t pt-8">
                        <div className="space-y-1">
                            <h2 className="text-sm font-medium">Video thumbnail hover</h2>
                            <p className="text-sm text-muted-foreground">
                                This is the default for the home page. A GIF or muted preview is created for new uploads.
                                A video that does not have one yet keeps the zoom.
                            </p>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="home-hover">Hover style</Label>
                            <Select
                                value={hoverPreview}
                                onValueChange={(value) => {
                                    if (isHomeHoverPreview(value)) setHoverPreview(value)
                                }}
                            >
                                <SelectTrigger id="home-hover" className="max-w-sm">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {HOME_HOVER_OPTIONS.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-sm text-muted-foreground">{selectedHover?.description}</p>
                        </div>
                    </section>

                    <Button type="submit" disabled={isSubmitting || isTesting}>
                        {isSubmitting ? "Finishing setup" : "Finish setup"}
                    </Button>
                </form>
            </CardContent>
        </Card>
    )
}
