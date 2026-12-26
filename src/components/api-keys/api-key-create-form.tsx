"use client"

import { useI18n } from "@/components/i18n-provider"
import { useLocalToday, type ApiKeyCreateFormState } from "@/components/api-keys/use-api-key-manager"
import type { ApiKeyFieldIds } from "@/components/api-keys/api-key-helpers"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

/** Renders the create-key form with name and expiry date side by side, allowed origin, and the disable-expiry switch. */
export function ApiKeyCreateForm({
    form,
    ids,
    className,
    namePlaceholder,
    endOfDayNote,
    originHint,
    stillValidHint,
    submitLabel,
}: {
    form: ApiKeyCreateFormState
    ids: ApiKeyFieldIds
    className: string
    namePlaceholder: string
    endOfDayNote?: string
    originHint: string
    stillValidHint: string
    submitLabel: string
}) {
    const { t } = useI18n()
    const today = useLocalToday()

    return (
        <form
            className={className}
            onSubmit={(event) => {
                event.preventDefault()
                void form.create()
            }}
        >
            <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                    <Label htmlFor={ids.name}>{t("workspace.keys.name")}</Label>
                    <Input
                        id={ids.name}
                        value={form.name}
                        maxLength={60}
                        placeholder={namePlaceholder}
                        onChange={(event) => form.setName(event.target.value)}
                    />
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor={ids.expiry}>{t("workspace.keys.expiryDate")}</Label>
                    <Input
                        id={ids.expiry}
                        type="date"
                        min={today}
                        value={form.expiresOn}
                        disabled={form.disableExpiry}
                        onChange={(event) => form.setExpiresOn(event.target.value)}
                    />
                </div>
            </div>
            {endOfDayNote !== undefined && (
                <p className="-mt-2 text-sm text-muted-foreground">
                    {endOfDayNote}
                </p>
            )}
            <div className="flex flex-col gap-2">
                <Label htmlFor={ids.origin}>{t("workspace.keys.origin")}</Label>
                <Input
                    id={ids.origin}
                    type="url"
                    value={form.allowedOrigin}
                    placeholder="https://example.com"
                    onChange={(event) => form.setAllowedOrigin(event.target.value)}
                />
                <p className="text-sm text-muted-foreground">
                    {originHint}
                </p>
            </div>
            <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                    <Label htmlFor={ids.disableExpiry}>{t("workspace.keys.disableExpiry")}</Label>
                    <p className="text-sm text-muted-foreground">
                        {form.disableExpiry
                            ? stillValidHint
                            : t("workspace.keys.ignoreDate")}
                    </p>
                </div>
                <Switch
                    id={ids.disableExpiry}
                    checked={form.disableExpiry}
                    onCheckedChange={form.setDisableExpiry}
                />
            </div>
            <Button type="submit" disabled={form.creating || form.name.trim() === ""}>
                {form.creating ? t("workspace.keys.creating") : submitLabel}
            </Button>
        </form>
    )
}
