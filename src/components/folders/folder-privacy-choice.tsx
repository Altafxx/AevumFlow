"use client"
import { Lock, Users, UserPlus, type LucideIcon } from "lucide-react"
import { FOLDER_VISIBILITY_OPTIONS, FolderVisibility } from "@/lib/folder-visibility"
import { useI18n } from "@/components/i18n-provider"

export const PRIVACY_ICONS: Record<FolderVisibility, LucideIcon> = {
    [FolderVisibility.WORKSPACE]: Users,
    [FolderVisibility.INVITATION]: UserPlus,
    [FolderVisibility.PRIVATE]: Lock,
}

/** Radio group for picking a folder's privacy setting (Workspace wide, Invitation, or Private). */
export function PrivacyChoice({
    name,
    value,
    onChange,
    disabled,
}: {
    name: string
    value: FolderVisibility
    onChange: (next: FolderVisibility) => void
    disabled?: boolean
}) {
    const { t } = useI18n()
    return (
        <div role="radiogroup" aria-label={t("media.folders.privacyGroup")} className="space-y-2">
            {FOLDER_VISIBILITY_OPTIONS.map((option) => {
                const Icon = PRIVACY_ICONS[option.value]
                const checked = option.value === value
                return (
                    <label
                        key={option.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${checked ? "border-primary bg-primary/5" : "hover:bg-muted/50"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={checked}
                            disabled={disabled}
                            onChange={() => onChange(option.value)}
                            className="sr-only"
                        />
                        <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${checked ? "text-primary" : "text-muted-foreground"}`} />
                        <span className="min-w-0">
                            <span className="block text-sm font-medium">{t(`folderVisibility.${option.value}.label`)}</span>
                            <span className="block text-sm text-muted-foreground">{t(`folderVisibility.${option.value}.description`)}</span>
                        </span>
                    </label>
                )
            })}
        </div>
    )
}
