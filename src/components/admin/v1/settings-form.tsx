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
    homeHoverPreview,
}: {
    requireEmailVerification: boolean
    requireApiKeyForPublic: boolean
    homeHoverPreview: HomeHoverPreview
}) {
    const [requireVerification, setRequireVerification] = useState(requireEmailVerification)
    const [requirePublicKey, setRequirePublicKey] = useState(requireApiKeyForPublic)
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [isSaving, setIsSaving] = useState(false)
    const selected = HOME_HOVER_OPTIONS.find((option) => option.value === hoverPreview)

    const onSave = async () => {
        try {
            setIsSaving(true)
            const result = await updateSiteSettings({
                requireEmailVerification: requireVerification,
                requireApiKeyForPublic: requirePublicKey,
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
                    </p>
                </div>
                <Switch
                    id="require-verification"
                    checked={requireVerification}
                    onCheckedChange={setRequireVerification}
                />
            </div>

            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor="require-api-key">Require an API key for public videos</Label>
                    <p className="text-sm text-muted-foreground">
                        A public playback link needs a valid API key, or a signed-in session on this site.
                        Other players add <span className="font-mono">?key=</span> to the link.
                    </p>
                </div>
                <Switch
                    id="require-api-key"
                    checked={requirePublicKey}
                    onCheckedChange={setRequirePublicKey}
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="home-hover">Home hover</Label>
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
