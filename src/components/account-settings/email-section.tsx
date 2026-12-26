"use client"

import {
    abandonEmailChange,
    changeNewEmailAddress,
    confirmCurrentEmailCode,
    confirmNewEmailCode,
    requestCurrentEmailCode,
    requestNewEmailCode,
    saveEmailWithPassword,
} from "@/app/action/account"
import { CodeField } from "@/components/account-settings/code-field"
import type { ApplyAccountAction } from "@/components/account-settings/types"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AccountSettingsView } from "@/lib/account-settings"
import { emailSchema } from "@/lib/schemas/account"
import { zodError } from "@/lib/schemas/result"
import { LoaderPinwheel } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the email section: the code-verified current/new email flow when codes are required, otherwise a direct change with the current password. */
export function EmailSection({
    settings,
    busy,
    apply,
}: {
    settings: AccountSettingsView
    busy: string | null
    apply: ApplyAccountAction
}) {
    const { locale, t } = useI18n()
    const [email, setEmail] = useState("")
    const [emailCode, setEmailCode] = useState("")
    const [emailPassword, setEmailPassword] = useState("")

    const emailCodes = settings.emailCodeRequired

    return (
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
    )
}
