"use client"

import { useI18n } from "@/components/i18n-provider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** Renders a numeric 6-digit one-time verification code input for email and password change flows. */
export function CodeField({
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
