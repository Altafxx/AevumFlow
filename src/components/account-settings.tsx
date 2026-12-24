"use client"

import {
    abandonEmailChange,
    abandonPasswordReset,
    changeNewEmailAddress,
    confirmCurrentEmailCode,
    confirmNewEmailCode,
    confirmPasswordCode,
    requestCurrentEmailCode,
    requestNewEmailCode,
    requestPasswordCode,
    saveAccountPrivacy,
    saveAccountProfileDetails,
    saveAccountUsername,
    saveEmailWithPassword,
    savePasswordAfterCode,
    savePasswordWithCurrent,
} from "@/app/action/account"
import type { AccountSettingsView } from "@/lib/account-settings"
import { AvatarUploader } from "@/components/avatar-uploader"
import { TwoFactorSettings } from "@/components/two-factor-settings"
import { SessionListSettings } from "@/components/session-list-settings"
import { Button } from "@/components/ui/button"
import { SettingsSection } from "@/components/settings-section"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { LoaderPinwheel } from "lucide-react"
import { useSession } from "next-auth/react"
import { useState } from "react"
import { toast } from "sonner"
import { emailSchema, passwordChangeSchema, usernameSchema, userProfileDetailsSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"

/** Renders a numeric 6-digit one-time verification code input for email and password change flows. */
function CodeField({
    id,
    value,
    onChange,
}: {
    id: string
    value: string
    onChange: (value: string) => void
}) {
    return (
        <div className="space-y-2">
            <Label htmlFor={id}>Code</Label>
            <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={value}
                onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit code"
            />
        </div>
    )
}

/** Renders the `/settings` account management page for profile details, username, email, password, 2FA, privacy, and active sessions. */
export function AccountSettings({ initial }: { initial: AccountSettingsView }) {
    const { update } = useSession()
    const [settings, setSettings] = useState(initial)
    const [firstName, setFirstName] = useState(initial.firstName)
    const [middleName, setMiddleName] = useState(initial.middleName)
    const [lastName, setLastName] = useState(initial.lastName)
    const [dateOfBirth, setDateOfBirth] = useState(initial.dateOfBirth)
    const [username, setUsername] = useState(initial.username)
    const [email, setEmail] = useState("")
    const [emailCode, setEmailCode] = useState("")
    const [emailPassword, setEmailPassword] = useState("")
    const [currentPassword, setCurrentPassword] = useState("")
    const [password, setPassword] = useState("")
    const [confirmation, setConfirmation] = useState("")
    const [passwordCode, setPasswordCode] = useState("")
    const [busy, setBusy] = useState<string | null>(null)

    const apply = async (
        key: string,
        action: () => Promise<{ error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }>,
        success: string,
    ) => {
        setBusy(key)
        try {
            const result = await action()
            if ("settings" in result && result.settings) setSettings(result.settings)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            await update()
            toast.success(success)
        } catch {
            toast.error("Could not update the account")
        } finally {
            setBusy(null)
        }
    }

    const emailCodes = settings.emailCodeRequired
    const passwordCodes = settings.passwordCodeRequired && Boolean(settings.email)

    return (
        <div>
            <header className="pb-8">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Settings</h1>
                <p className="mt-2 text-muted-foreground">Your profile, sign-in details, and account security.</p>
            </header>

            <SettingsSection title="Profile" description="Your photo and name appear on your videos and profile page.">
                <div className="space-y-5">
                    <AvatarUploader
                        name={settings.name}
                        username={settings.username}
                        initialImage={settings.image}
                        size="lg"
                    />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="space-y-2">
                            <Label htmlFor="account-first-name">First name</Label>
                            <Input id="account-first-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={40} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="account-middle-name">Middle name <span className="font-normal text-muted-foreground">(optional)</span></Label>
                            <Input id="account-middle-name" value={middleName} onChange={(event) => setMiddleName(event.target.value)} maxLength={40} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="account-last-name">Last name</Label>
                            <Input id="account-last-name" value={lastName} onChange={(event) => setLastName(event.target.value)} maxLength={40} />
                        </div>
                    </div>
                    <div className="space-y-2 sm:max-w-[calc((100%-2rem)/3)]">
                        <Label htmlFor="account-dob">Date of birth</Label>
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
                                toast.error(zodError(parsed.error))
                                return
                            }
                            apply("profile", () => saveAccountProfileDetails(parsed.data), "Profile updated")
                        }}
                    >
                        {busy === "profile" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                        Save profile
                    </Button>
                </div>
            </SettingsSection>

            <SettingsSection
                title="Username"
                description="Your profile link and sign-in name. You can change it once a day, and nobody else can take your old one for 7 days."
            >
                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="account-username">Username</Label>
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
                                You can change your username again after {new Date(settings.usernameNextChangeAt).toLocaleString()}.
                            </p>
                        ) : null}
                    </div>
                    <Button
                        type="button"
                        disabled={busy !== null || settings.usernameNextChangeAt !== null || username.trim().toLowerCase() === settings.username}
                        onClick={() => {
                            const parsed = usernameSchema.safeParse(username)
                            if (!parsed.success) {
                                toast.error(zodError(parsed.error))
                                return
                            }
                            apply("username", () => saveAccountUsername(parsed.data), "Username updated")
                        }}
                    >
                        {busy === "username" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                        Save username
                    </Button>
                </div>
            </SettingsSection>

            <SettingsSection
                title="Email"
                description={
                    <>
                        {settings.email ? <>Currently <span className="font-medium text-foreground">{settings.email}</span>.</> : "No email address yet."}
                        {emailCodes && settings.email ? " To change it, confirm a code sent to this address, then a second code sent to the new one." : ""}
                        {emailCodes && !settings.email ? " A code is sent to the new address before it is saved." : ""}
                    </>
                }
            >
                <div className="space-y-4">
                    {emailCodes && settings.email && settings.emailStep === "idle" ? (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => apply("email-send", () => requestCurrentEmailCode(), "Code sent to your current email")}
                        >
                            {busy === "email-send" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                            Send code
                        </Button>
                    ) : null}

                    {emailCodes && settings.email && settings.emailStep === "verify-current" ? (
                        <>
                            <CodeField id="current-email-code" value={emailCode} onChange={setEmailCode} />
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => apply("email-verify", async () => {
                                        const result = await confirmCurrentEmailCode(emailCode)
                                        if (!("error" in result)) setEmailCode("")
                                        return result
                                    }, "Current email confirmed")}
                                >
                                    {busy === "email-verify" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    Verify code
                                </Button>
                                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("email-send", () => requestCurrentEmailCode(), "Code sent")}>
                                    Send again
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-cancel", () => abandonEmailChange(), "Email change cancelled")}>
                                    Cancel
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {emailCodes && settings.emailStep === "enter-new" ? (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="new-email">New email</Label>
                                <Input id="new-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => {
                                        const parsed = emailSchema.safeParse(email)
                                        if (!parsed.success) {
                                            toast.error(zodError(parsed.error))
                                            return
                                        }
                                        apply("email-new", () => requestNewEmailCode(parsed.data), "Code sent to the new email")
                                    }}
                                >
                                    {busy === "email-new" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    Send code
                                </Button>
                                {settings.email ? (
                                    <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-cancel", () => abandonEmailChange(), "Email change cancelled")}>
                                        Cancel
                                    </Button>
                                ) : null}
                            </div>
                        </>
                    ) : null}

                    {emailCodes && settings.emailStep === "verify-new" ? (
                        <>
                            <p className="text-sm text-muted-foreground">
                                Code sent to {settings.pendingEmail}.
                            </p>
                            <CodeField id="new-email-code" value={emailCode} onChange={setEmailCode} />
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => apply("email-confirm", async () => {
                                        const result = await confirmNewEmailCode(emailCode)
                                        if (!("error" in result)) {
                                            setEmailCode("")
                                            setEmail("")
                                        }
                                        return result
                                    }, "Email updated")}
                                >
                                    {busy === "email-confirm" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    Confirm email
                                </Button>
                                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("email-new", () => requestNewEmailCode(settings.pendingEmail ?? ""), "Code sent")}>
                                    Send again
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-different", () => changeNewEmailAddress(), "Enter a different email")}>
                                    Use a different email
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {!emailCodes ? (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="direct-email">New email</Label>
                                <Input id="direct-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                            </div>
                            {settings.hasPassword ? (
                                <div className="space-y-2">
                                    <Label htmlFor="email-password">Current password</Label>
                                    <Input id="email-password" type="password" autoComplete="current-password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} />
                                </div>
                            ) : null}
                            <Button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                    const parsed = emailSchema.safeParse(email)
                                    if (!parsed.success) {
                                        toast.error(zodError(parsed.error))
                                        return
                                    }
                                    apply("email-save", async () => {
                                        const result = await saveEmailWithPassword(parsed.data, emailPassword)
                                        if (!("error" in result)) {
                                            setEmail("")
                                            setEmailPassword("")
                                        }
                                        return result
                                    }, "Email updated")
                                }}
                            >
                                {busy === "email-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                Save email
                            </Button>
                        </>
                    ) : null}
                </div>
            </SettingsSection>

            <SettingsSection
                title="Password"
                description={passwordCodes
                    ? "Confirm a code sent to your email, then choose a new password."
                    : "Choose a new password for this account."}
            >
                <div className="space-y-4">
                    {passwordCodes && settings.passwordStep === "idle" ? (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => apply("password-send", () => requestPasswordCode(), "Code sent to your email")}
                        >
                            {busy === "password-send" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                            Send code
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
                                    }, "Code confirmed")}
                                >
                                    {busy === "password-verify" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    Verify code
                                </Button>
                                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("password-send", () => requestPasswordCode(), "Code sent")}>
                                    Send again
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("password-cancel", () => abandonPasswordReset(), "Password reset cancelled")}>
                                    Cancel
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {passwordCodes && settings.passwordStep === "choose-password" ? (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="new-password">New password</Label>
                                <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="confirm-password">Confirm password</Label>
                                <Input id="confirm-password" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => {
                                        const parsed = passwordChangeSchema.safeParse({ password, confirmation })
                                        if (!parsed.success) {
                                            toast.error(zodError(parsed.error))
                                            return
                                        }
                                        apply("password-save", async () => {
                                            const result = await savePasswordAfterCode(parsed.data.password, parsed.data.confirmation)
                                            if (!("error" in result)) {
                                                setPassword("")
                                                setConfirmation("")
                                            }
                                            return result
                                        }, "Password updated")
                                    }}
                                >
                                    {busy === "password-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    Save password
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("password-cancel", () => abandonPasswordReset(), "Password reset cancelled")}>
                                    Cancel
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {!passwordCodes ? (
                        <>
                            {settings.hasPassword ? (
                                <div className="space-y-2">
                                    <Label htmlFor="current-password">Current password</Label>
                                    <Input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
                                </div>
                            ) : null}
                            <div className="space-y-2">
                                <Label htmlFor="direct-password">New password</Label>
                                <Input id="direct-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="direct-confirm">Confirm password</Label>
                                <Input id="direct-confirm" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                            </div>
                            <Button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                    const parsed = passwordChangeSchema.safeParse({ password, confirmation })
                                    if (!parsed.success) {
                                        toast.error(zodError(parsed.error))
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
                                    }, "Password updated")
                                }}
                            >
                                {busy === "password-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                Save password
                            </Button>
                        </>
                    ) : null}
                </div>
            </SettingsSection>

            <TwoFactorSettings
                initialTotpEnabled={settings.totpEnabled}
                initialEmailTwoFactorEnabled={settings.emailTwoFactorEnabled}
                hasEmail={Boolean(settings.email)}
                hasPassword={settings.hasPassword}
                smtpAvailable={settings.smtpAvailable}
            />

            <SettingsSection
                title="Privacy"
                description="Control what other people see on your profile page."
            >
                <div className="flex items-start justify-between gap-6">
                    <div className="space-y-1">
                        <Label htmlFor="private-account">Private account</Label>
                        <p className="text-sm text-muted-foreground">
                            Hide your profile videos and stats from other visitors on /u/{settings.username}. Videos you mark Public can still be watched directly.
                        </p>
                    </div>
                    <Switch
                        id="private-account"
                        checked={settings.isPrivate}
                        disabled={busy !== null}
                        onCheckedChange={(checked) => {
                            apply(
                                "privacy",
                                () => saveAccountPrivacy(checked),
                                checked ? "Account set to private" : "Account set to public",
                            )
                        }}
                    />
                </div>
            </SettingsSection>

            <SessionListSettings />
        </div>
    )
}
