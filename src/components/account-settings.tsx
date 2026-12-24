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
import { useI18n } from "@/components/i18n-provider"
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
    const { t } = useI18n()
    return (
        <div className="space-y-2">
            <Label htmlFor={id}>{t("settings.code")}</Label>
            <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={value}
                onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={t("settings.codePlaceholder")}
            />
        </div>
    )
}

/** Renders the `/settings` account management page for profile details, username, email, password, 2FA, privacy, and active sessions. */
export function AccountSettings({ initial }: { initial: AccountSettingsView }) {
    const { locale, t } = useI18n()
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
            toast.error(t("settings.updateFailed"))
        } finally {
            setBusy(null)
        }
    }

    const emailCodes = settings.emailCodeRequired
    const passwordCodes = settings.passwordCodeRequired && Boolean(settings.email)

    return (
        <div>
            <header className="pb-8">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("settings.title")}</h1>
                <p className="mt-2 text-muted-foreground">{t("settings.subtitle")}</p>
            </header>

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

            <SettingsSection
                title={t("settings.username.title")}
                description={t("settings.username.description")}
            >
                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="account-username">{t("settings.username.label")}</Label>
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
                                {t("settings.username.nextChange", { date: new Date(settings.usernameNextChangeAt).toLocaleString(locale) })}
                            </p>
                        ) : null}
                    </div>
                    <Button
                        type="button"
                        disabled={busy !== null || settings.usernameNextChangeAt !== null || username.trim().toLowerCase() === settings.username}
                        onClick={() => {
                            const parsed = usernameSchema.safeParse(username)
                            if (!parsed.success) {
                                toast.error(zodError(parsed.error, locale))
                                return
                            }
                            apply("username", () => saveAccountUsername(parsed.data), t("settings.username.saved"))
                        }}
                    >
                        {busy === "username" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                        {t("settings.username.save")}
                    </Button>
                </div>
            </SettingsSection>

            <SettingsSection
                title={t("settings.email.title")}
                description={
                    <>
                        {settings.email ? <>{t("settings.email.current")} <span className="font-medium text-foreground">{settings.email}</span>.</> : t("settings.email.none")}
                        {emailCodes && settings.email ? ` ${t("settings.email.twoCodes")}` : ""}
                        {emailCodes && !settings.email ? ` ${t("settings.email.newCode")}` : ""}
                    </>
                }
            >
                <div className="space-y-4">
                    {emailCodes && settings.email && settings.emailStep === "idle" ? (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => apply("email-send", () => requestCurrentEmailCode(), t("settings.email.codeSentCurrent"))}
                        >
                            {busy === "email-send" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                            {t("settings.sendCode")}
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
                                    }, t("settings.email.currentConfirmed"))}
                                >
                                    {busy === "email-verify" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    {t("settings.verifyCode")}
                                </Button>
                                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("email-send", () => requestCurrentEmailCode(), t("settings.codeSent"))}>
                                    {t("settings.sendAgain")}
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-cancel", () => abandonEmailChange(), t("settings.email.cancelled"))}>
                                    {t("common.cancel")}
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {emailCodes && settings.emailStep === "enter-new" ? (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="new-email">{t("settings.email.newLabel")}</Label>
                                <Input id="new-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => {
                                        const parsed = emailSchema.safeParse(email)
                                        if (!parsed.success) {
                                            toast.error(zodError(parsed.error, locale))
                                            return
                                        }
                                        apply("email-new", () => requestNewEmailCode(parsed.data), t("settings.email.codeSentNew"))
                                    }}
                                >
                                    {busy === "email-new" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    {t("settings.sendCode")}
                                </Button>
                                {settings.email ? (
                                    <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-cancel", () => abandonEmailChange(), t("settings.email.cancelled"))}>
                                        {t("common.cancel")}
                                    </Button>
                                ) : null}
                            </div>
                        </>
                    ) : null}

                    {emailCodes && settings.emailStep === "verify-new" ? (
                        <>
                            <p className="text-sm text-muted-foreground">
                                {t("settings.email.codeSentTo", { email: settings.pendingEmail ?? "" })}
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
                                    }, t("settings.email.saved"))}
                                >
                                    {busy === "email-confirm" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                    {t("settings.email.confirm")}
                                </Button>
                                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => apply("email-new", () => requestNewEmailCode(settings.pendingEmail ?? ""), t("settings.codeSent"))}>
                                    {t("settings.sendAgain")}
                                </Button>
                                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => apply("email-different", () => changeNewEmailAddress(), t("settings.email.enterDifferent"))}>
                                    {t("settings.email.useDifferent")}
                                </Button>
                            </div>
                        </>
                    ) : null}

                    {!emailCodes ? (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="direct-email">{t("settings.email.newLabel")}</Label>
                                <Input id="direct-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                            </div>
                            {settings.hasPassword ? (
                                <div className="space-y-2">
                                    <Label htmlFor="email-password">{t("settings.currentPassword")}</Label>
                                    <Input id="email-password" type="password" autoComplete="current-password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} />
                                </div>
                            ) : null}
                            <Button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                    const parsed = emailSchema.safeParse(email)
                                    if (!parsed.success) {
                                        toast.error(zodError(parsed.error, locale))
                                        return
                                    }
                                    apply("email-save", async () => {
                                        const result = await saveEmailWithPassword(parsed.data, emailPassword)
                                        if (!("error" in result)) {
                                            setEmail("")
                                            setEmailPassword("")
                                        }
                                        return result
                                    }, t("settings.email.saved"))
                                }}
                            >
                                {busy === "email-save" ? <LoaderPinwheel className="h-4 w-4 animate-spin" /> : null}
                                {t("settings.email.save")}
                            </Button>
                        </>
                    ) : null}
                </div>
            </SettingsSection>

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

            <TwoFactorSettings
                initialTotpEnabled={settings.totpEnabled}
                initialEmailTwoFactorEnabled={settings.emailTwoFactorEnabled}
                hasEmail={Boolean(settings.email)}
                hasPassword={settings.hasPassword}
                smtpAvailable={settings.smtpAvailable}
            />

            <SettingsSection
                title={t("settings.privacy")}
                description={t("settings.privacy.description")}
            >
                <div className="flex items-start justify-between gap-6">
                    <div className="space-y-1">
                        <Label htmlFor="private-account">{t("settings.privateAccount")}</Label>
                        <p className="text-sm text-muted-foreground">
                            {t("settings.privateAccount.hint", { username: settings.username })}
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
                                checked ? t("settings.privateAccount.on") : t("settings.privateAccount.off"),
                            )
                        }}
                    />
                </div>
            </SettingsSection>

            <SessionListSettings />
        </div>
    )
}
