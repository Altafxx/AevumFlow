"use client"

import { updateSiteSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SettingsSection } from "@/components/settings-section"
import { HOME_HOVER_OPTIONS, isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import {
    clampMaxUploadSizeMb,
    MAX_UPLOAD_SIZE_MB_MAX,
    MAX_UPLOAD_SIZE_MB_MIN,
} from "@/lib/upload-limit"
import {
    clampWorkerConcurrency,
    WORKER_CONCURRENCY_MAX,
    WORKER_CONCURRENCY_MIN,
    WORKER_CONCURRENCY_SLIDER_MAX,
} from "@/lib/worker-concurrency"
import { useState } from "react"
import { toast } from "sonner"

/** Renders the Admin → Settings form for account verification flags, playback/upload limits, and live worker concurrency, saved via `updateSiteSettings`. */
export function SiteSettingsForm({
    requireEmailVerification,
    requireApiKeyForPublic,
    requireEmailChangeCode,
    requirePasswordChangeCode,
    homeHoverPreview,
    encodeWorkerConcurrency,
    thumbnailWorkerConcurrency,
    maxUploadSizeMb,
    smtpEnabled,
}: {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    requireEmailChangeCode: boolean
    requirePasswordChangeCode: boolean
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency: number
    thumbnailWorkerConcurrency: number
    maxUploadSizeMb: number
    smtpEnabled: boolean
}) {
    const [requireVerification, setRequireVerification] = useState(requireEmailVerification)
    const [requirePublicKey, setRequirePublicKey] = useState(requireApiKeyForPublic)
    const [requireEmailCode, setRequireEmailCode] = useState(requireEmailChangeCode)
    const [requirePasswordCode, setRequirePasswordCode] = useState(requirePasswordChangeCode)
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [encodeWorkers, setEncodeWorkers] = useState(encodeWorkerConcurrency)
    const [thumbnailWorkers, setThumbnailWorkers] = useState(thumbnailWorkerConcurrency)
    const [uploadLimitMb, setUploadLimitMb] = useState(maxUploadSizeMb)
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
                encodeWorkerConcurrency: encodeWorkers,
                thumbnailWorkerConcurrency: thumbnailWorkers,
                maxUploadSizeMb: uploadLimitMb,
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
        <div>
            <SettingsSection
                title="Accounts"
                description={smtpEnabled
                    ? "What new and existing accounts must confirm by email."
                    : "What new and existing accounts must confirm by email. SMTP is off, so these can't send anything until it's on."}
            >
            <div className="space-y-6">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-verification">Require email verification</Label>
                    <p className="text-sm text-muted-foreground">
                        New accounts must open the verification email before they can sign in.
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
                    </p>
                </div>
                <Switch
                    id="require-password-change-code"
                    checked={requirePasswordCode}
                    onCheckedChange={setRequirePasswordCode}
                    disabled={!smtpEnabled}
                />
            </div>
            </div>
            </SettingsSection>

            <SettingsSection title="Playback" description="Who can play public links, and what Explore shows under the pointer.">
            <div className="space-y-6">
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
                <p className="text-sm text-muted-foreground">
                    {selected?.description} A GIF or muted preview is made for new uploads. Videos without one yet zoom instead.
                </p>
            </div>

            <div className="space-y-2">
                <Label htmlFor="max-upload-size-mb">Max upload size (MB)</Label>
                <Input
                    id="max-upload-size-mb"
                    type="number"
                    min={MAX_UPLOAD_SIZE_MB_MIN}
                    max={MAX_UPLOAD_SIZE_MB_MAX}
                    value={uploadLimitMb}
                    onChange={(e) => setUploadLimitMb(clampMaxUploadSizeMb(e.target.value))}
                    className="max-w-xs"
                />
                <p className="text-sm text-muted-foreground">
                    Largest video file accepted on upload, from {MAX_UPLOAD_SIZE_MB_MIN} MB to {MAX_UPLOAD_SIZE_MB_MAX} MB.
                </p>
            </div>
            </div>
            </SettingsSection>

            <SettingsSection
                title="Workers"
                description={`How many videos each worker processes at once, from 1 to ${WORKER_CONCURRENCY_MAX}. Changes apply live, without restarting containers.`}
            >
            <div className="space-y-4">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="encode-workers">Encoder workers</Label>
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {encodeWorkers} {encodeWorkers === 1 ? "worker" : "workers"}
                            </span>
                        </div>
                        <div className="flex items-center gap-3">
                            <input
                                id="encode-workers"
                                type="range"
                                min={WORKER_CONCURRENCY_MIN}
                                max={WORKER_CONCURRENCY_SLIDER_MAX}
                                value={Math.min(encodeWorkers, WORKER_CONCURRENCY_SLIDER_MAX)}
                                onChange={(e) => setEncodeWorkers(Number(e.target.value))}
                                className="w-full accent-primary cursor-pointer"
                            />
                            <Input
                                aria-label="Custom encoder workers"
                                type="number"
                                min={WORKER_CONCURRENCY_MIN}
                                max={WORKER_CONCURRENCY_MAX}
                                value={encodeWorkers}
                                onChange={(e) => {
                                    const parsed = Number(e.target.value)
                                    if (Number.isFinite(parsed)) setEncodeWorkers(clampWorkerConcurrency(parsed))
                                }}
                                className="w-20 tabular-nums"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="thumbnail-workers">Thumbnail / GIF workers</Label>
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {thumbnailWorkers} {thumbnailWorkers === 1 ? "worker" : "workers"}
                            </span>
                        </div>
                        <div className="flex items-center gap-3">
                            <input
                                id="thumbnail-workers"
                                type="range"
                                min={WORKER_CONCURRENCY_MIN}
                                max={WORKER_CONCURRENCY_SLIDER_MAX}
                                value={Math.min(thumbnailWorkers, WORKER_CONCURRENCY_SLIDER_MAX)}
                                onChange={(e) => setThumbnailWorkers(Number(e.target.value))}
                                className="w-full accent-primary cursor-pointer"
                            />
                            <Input
                                aria-label="Custom thumbnail workers"
                                type="number"
                                min={WORKER_CONCURRENCY_MIN}
                                max={WORKER_CONCURRENCY_MAX}
                                value={thumbnailWorkers}
                                onChange={(e) => {
                                    const parsed = Number(e.target.value)
                                    if (Number.isFinite(parsed)) setThumbnailWorkers(clampWorkerConcurrency(parsed))
                                }}
                                className="w-20 tabular-nums"
                            />
                        </div>
                    </div>
                </div>
            </div>
            </SettingsSection>

            <div className="grid gap-x-10 border-t py-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:col-start-2">
                    <Button type="button" onClick={onSave} disabled={isSaving}>
                        {isSaving ? "Saving…" : "Save settings"}
                    </Button>
                    <p className="text-sm text-muted-foreground">Saves accounts, playback, and workers.</p>
                </div>
            </div>
        </div>
    )
}
