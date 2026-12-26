"use client"

import { updateSiteSettings } from "@/app/action/settings"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SettingsSection } from "@/components/settings-section"
import { useI18n } from "@/components/i18n-provider"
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
    const { t } = useI18n()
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

            toast.success(t("admin.settings.saved"))
        } catch {
            toast.error(t("admin.settings.saveFailed"))
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <div>
            <SettingsSection
                title={t("admin.settings.accounts")}
                description={smtpEnabled
                    ? t("admin.settings.accountsDescription")
                    : t("admin.settings.accountsDescriptionOff")}
            >
            <div className="space-y-6">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-verification">{t("admin.settings.requireVerification")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("admin.settings.requireVerificationHint")}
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
                    <Label htmlFor="require-email-change-code">{t("admin.settings.emailChangeCode")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("admin.settings.emailChangeCodeHint")}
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
                    <Label htmlFor="require-password-change-code">{t("admin.settings.passwordChangeCode")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("admin.settings.passwordChangeCodeHint")}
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

            <SettingsSection title={t("admin.settings.playback")} description={t("admin.settings.playbackDescription")}>
            <div className="space-y-6">
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-api-key">{t("admin.settings.requireApiKey")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {t("admin.settings.requireApiKeyHint")}
                    </p>
                </div>
                <Switch
                    id="require-api-key"
                    checked={requirePublicKey}
                    onCheckedChange={setRequirePublicKey}
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="home-hover">{t("admin.settings.exploreHover")}</Label>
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
                                {t(`admin.settings.hover.${option.value}.label`)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                    {selected ? t(`admin.settings.hover.${selected.value}.description`) : null}{" "}{t("admin.settings.hoverNote")}
                </p>
            </div>

            <div className="space-y-2">
                <Label htmlFor="max-upload-size-mb">{t("admin.settings.maxUpload")}</Label>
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
                    {t("admin.settings.maxUploadHint", { min: MAX_UPLOAD_SIZE_MB_MIN, max: MAX_UPLOAD_SIZE_MB_MAX })}
                </p>
            </div>
            </div>
            </SettingsSection>

            <SettingsSection
                title={t("admin.settings.workers")}
                description={t("admin.settings.workersDescription", { max: WORKER_CONCURRENCY_MAX })}
            >
            <div className="space-y-4">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="encode-workers">{t("admin.settings.encoderWorkers")}</Label>
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {t(encodeWorkers === 1 ? "admin.settings.workerCount.one" : "admin.settings.workerCount.other", { count: encodeWorkers })}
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
                                aria-label={t("admin.settings.customEncoderWorkers")}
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
                            <Label htmlFor="thumbnail-workers">{t("admin.settings.thumbnailWorkers")}</Label>
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {t(thumbnailWorkers === 1 ? "admin.settings.workerCount.one" : "admin.settings.workerCount.other", { count: thumbnailWorkers })}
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
                                aria-label={t("admin.settings.customThumbnailWorkers")}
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
                        {isSaving ? t("common.saving") : t("admin.settings.save")}
                    </Button>
                    <p className="text-sm text-muted-foreground">{t("admin.settings.saveHint")}</p>
                </div>
            </div>
        </div>
    )
}
