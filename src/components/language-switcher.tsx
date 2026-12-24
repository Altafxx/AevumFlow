"use client"

import { useI18n } from "@/components/i18n-provider"
import { LOCALE_LABELS, SUPPORTED_LOCALES } from "@/lib/i18n/messages"

/** Renders a compact segmented button group for switching the active UI locale via `useI18n`. */
export function LanguageSegment() {
    const { locale, setLocale } = useI18n()

    return (
        <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center rounded-md border bg-muted/40 p-0.5"
        >
            {SUPPORTED_LOCALES.map((code) => {
                const active = locale === code
                const label = LOCALE_LABELS[code]
                return (
                    <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        title={label.name}
                        onClick={() => setLocale(code)}
                        className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                            active
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        {label.short}
                    </button>
                )
            })}
        </div>
    )
}
