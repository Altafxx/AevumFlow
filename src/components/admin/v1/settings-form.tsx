"use client"

import { updateSiteSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { HOME_HOVER_OPTIONS, isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import { useState } from "react"
import { toast } from "sonner"

export function SiteSettingsForm({
    requireEmailVerification,
    requireApiKeyForPublic,
    requireEmailChangeCode,
    requirePasswordChangeCode,
    homeHoverPreview,
    smtpEnabled,
}: {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
    smtpEnabled: boolean
}) {
    const [requireVerification, setRequireVerification] = useState(requireEmailVerification)
    const [requirePublicKey, setRequirePublicKey] = useState(requireApiKeyForPublic)
    const [requireEmailCode, setRequireEmailCode] = useState(requireEmailChangeCode)
    const [requirePasswordCode, setRequirePasswordCode] = useState(requirePasswordChangeCode)
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [isSaving, setIsSaving] = useState(false)
    const selected = HOME_HOVER_OPTIONS.find((option) => option.value === hoverPreview)

    const onSave = async () => {
        try {
            setIsSaving(true)
            const result = await updateSiteSettings({
                requireEmailVerification: requireVerification,
                requireApiKeyForPublic: requirePublicKey,
                requireEmailChangeCode: requireEmailCode,
                requirePasswordChangeCode: requirePasswordCode,
                homeHoverPreview: hoverPreview,
            })

            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }

            toast.success("Settings saved")
        } catch {
            toast.error("Could not save the settings")
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <div className="flex flex-col gap-8">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-verification">Require email verification</Label>
                    <p className="text-sm text-muted-foreground">
                        New accounts must open the verification email before they can sign in.
                        {smtpEnabled ? "" : " SMTP is off, so this does not send email."}
                    </p>
                </div>
                <Switch
                    id="require-verification"
                    checked={requireVerification}
                    onCheckedChange={setRequireVerification}
                    disabled={!smtpEnabled}
                />
            </div>

            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-email-change-code">Email a code to change email</Label>
                    <p className="text-sm text-muted-foreground">
                        When mail is configured, a code is sent to the current email and then to the new email. Turn this off to change the email with the current password.
                        {smtpEnabled ? "" : " SMTP is off, so this does not send email."}
                    </p>
                </div>
                <Switch
                    id="require-email-change-code"
                    checked={requireEmailCode}
                    onCheckedChange={setRequireEmailCode}
                    disabled={!smtpEnabled}
                />
            </div>

            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-password-change-code">Email a code to change password</Label>
                    <p className="text-sm text-muted-foreground">
                        When mail is configured, a code is sent before the password can be changed. Turn this off to change it with the current password.
                        {smtpEnabled ? "" : " SMTP is off, so this does not send email."}
                    </p>
                </div>
                <Switch
                    id="require-password-change-code"
                    checked={requirePasswordCode}
                    onCheckedChange={setRequirePasswordCode}
                    disabled={!smtpEnabled}
                />
            </div>

            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-api-key">Require an API key for public videos</Label>
                    <p className="text-sm text-muted-foreground">
                        A public master.m3u8 link plays only with a valid API key. Signing in plays the video on its page.
                    </p>
                </div>
                <Switch
                    id="require-api-key"
                    checked={requirePublicKey}
                    onCheckedChange={setRequirePublicKey}
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="home-hover">Explore hover</Label>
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
                <p className="text-sm text-muted-foreground">{selected?.description}</p>
            </div>

            <div>
                <Button type="button" onClick={onSave} disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save settings"}
                </Button>
            </div>
        </div>
    )
}
