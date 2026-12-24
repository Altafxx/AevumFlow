"use client"

import { Suspense, useEffect, useRef, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { CalendarDays, LoaderCircle, Search, X } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { TagText } from "@/components/tags-field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MAX_SEARCH_LENGTH } from "@/lib/video-search"
import { cn } from "@/lib/utils"

const TYPING_DELAY_MS = 350
const SEARCH_KEYS = ["q", "tag", "from", "to", "tz"] as const

/** Upload date presets, as the number of days before today that the range starts on. */
const DATE_PRESETS = { today: 0, week: 6, month: 29, year: 364 } as const
type DatePreset = keyof typeof DATE_PRESETS
type DateMode = "any" | DatePreset | "custom"

/**
 * The calendar day `daysAgo` days before today at UTC offset `tz` (`getTimezoneOffset()` minutes), as `YYYY-MM-DD`.
 * Taking the offset from the URL keeps the server render and the browser on the same "today".
 */
function localDay(daysAgo: number, tz: number) {
    return new Date(Date.now() - tz * 60_000 - daysAgo * 86_400_000).toISOString().slice(0, 10)
}

function dateModeFor(from: string, to: string, tz: number): DateMode {
    if (!from && !to) return "any"
    if (!to) {
        for (const [preset, days] of Object.entries(DATE_PRESETS)) {
            if (from === localDay(days, tz)) return preset as DatePreset
        }
    }
    return "custom"
}

function SearchBarInner({ admin, className }: { admin?: boolean; className?: string }) {
    const { t } = useI18n()
    const router = useRouter()
    const pathname = usePathname()
    const params = useSearchParams()
    const [pending, startTransition] = useTransition()
    const [customOpen, setCustomOpen] = useState(false)
    const form = useRef<HTMLFormElement>(null)
    const typing = useRef<ReturnType<typeof setTimeout> | null>(null)

    const q = params.get("q") ?? ""
    const from = params.get("from") ?? ""
    const to = params.get("to") ?? ""
    const tags = params.getAll("tag")
    const active = Boolean(q.trim() || from || to || tags.length > 0)
    const dateMode: DateMode = customOpen ? "custom" : dateModeFor(from, to, Number(params.get("tz")) || 0)

    // Follows URL changes made elsewhere (tag links, back/forward) without overwriting the field being typed in.
    useEffect(() => {
        const values: Record<string, string> = { q, from, to }
        for (const [name, value] of Object.entries(values)) {
            const field = form.current?.elements.namedItem(name)
            if (field instanceof HTMLInputElement && field !== document.activeElement && field.value !== value) field.value = value
        }
    }, [q, from, to])

    /** Applies a change to the URL search, returning to page 1 and recording the browser's offset whenever a date is set. */
    const navigate = (update: (next: URLSearchParams) => void) => {
        // The live URL, not this render's params: a debounced text change must keep a date picked meanwhile.
        const next = new URLSearchParams(window.location.search)
        update(next)
        next.delete("page")
        if (next.get("from") || next.get("to")) next.set("tz", String(new Date().getTimezoneOffset()))
        else next.delete("tz")
        const query = next.toString()
        startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }))
    }

    const setText = (value: string, delay = TYPING_DELAY_MS) => {
        if (typing.current) clearTimeout(typing.current)
        typing.current = setTimeout(() => {
            navigate((next) => (value.trim() ? next.set("q", value) : next.delete("q")))
        }, delay)
    }

    const setDay = (key: "from" | "to", value: string) => {
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return
        navigate((next) => (value ? next.set(key, value) : next.delete(key)))
    }

    const setDateMode = (mode: string) => {
        if (mode === "custom") {
            setCustomOpen(true)
            return
        }
        setCustomOpen(false)
        navigate((next) => {
            next.delete("to")
            if (mode in DATE_PRESETS) next.set("from", localDay(DATE_PRESETS[mode as DatePreset], new Date().getTimezoneOffset()))
            else next.delete("from")
        })
    }

    const removeTag = (tag: string) =>
        navigate((next) => {
            const rest = next.getAll("tag").filter((value) => value !== tag)
            next.delete("tag")
            rest.forEach((value) => next.append("tag", value))
        })

    const clear = () => {
        if (typing.current) clearTimeout(typing.current)
        setCustomOpen(false)
        // The fields are uncontrolled, and this render's params still hold the old search, so empty them directly.
        for (const field of form.current?.querySelectorAll("input") ?? []) field.value = ""
        navigate((next) => SEARCH_KEYS.forEach((key) => next.delete(key)))
    }

    const SearchIcon = pending ? LoaderCircle : Search

    return (
        <form
            ref={form}
            role="search"
            aria-label={t("search.label")}
            aria-busy={pending}
            className={cn("flex flex-col gap-2.5", className)}
            onSubmit={(event) => {
                event.preventDefault()
                const value = new FormData(event.currentTarget).get("q")
                setText(typeof value === "string" ? value : "", 0)
            }}
        >
            <div className="flex h-10 items-center rounded-lg border border-input bg-background shadow-xs transition-shadow [&:has(input[type=search]:focus-visible)]:ring-2 [&:has(input[type=search]:focus-visible)]:ring-ring/40">
                <div className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
                    <SearchIcon
                        aria-hidden
                        className={cn("size-4 shrink-0 text-muted-foreground", pending && "animate-spin motion-reduce:animate-none")}
                    />
                    {tags.length > 0 ? (
                        <ul className="flex shrink-0 items-center gap-1" aria-label={t("search.tags")}>
                            {tags.map((tag) => (
                                <li key={tag} className="flex items-center gap-0.5 rounded-md bg-muted py-0.5 pl-2 pr-0.5 text-xs font-medium">
                                    <TagText name={tag} />
                                    <button
                                        type="button"
                                        aria-label={t("explore.clearTag", { tag })}
                                        onClick={() => removeTag(tag)}
                                        className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <X className="size-3" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    <input
                        type="search"
                        name="q"
                        aria-label={t("search.label")}
                        defaultValue={q}
                        maxLength={MAX_SEARCH_LENGTH}
                        placeholder={admin ? t("search.placeholderAdmin") : t("search.placeholder")}
                        onChange={(event) => setText(event.target.value)}
                        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm [&::-webkit-search-cancel-button]:hidden"
                    />
                </div>
                {active ? (
                    <button
                        type="button"
                        aria-label={t("search.clear")}
                        title={t("search.clear")}
                        onClick={clear}
                        className="mx-1 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <X className="size-4" />
                    </button>
                ) : null}
                <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
                <Select value={dateMode} onValueChange={setDateMode}>
                    <SelectTrigger
                        aria-label={t("search.date.label")}
                        className={cn(
                            "h-full w-auto shrink-0 gap-2 rounded-l-none rounded-r-lg border-0 px-3 shadow-none hover:bg-muted/60 focus:ring-0 focus-visible:bg-muted",
                            dateMode === "any" ? "text-muted-foreground" : "font-medium text-foreground",
                        )}
                    >
                        <CalendarDays aria-hidden className={cn("size-4 shrink-0", dateMode !== "any" && "max-sm:text-primary")} />
                        <span className="max-sm:sr-only">
                            <SelectValue />
                        </span>
                    </SelectTrigger>
                    <SelectContent align="end">
                        <SelectItem value="any">{t("search.date.any")}</SelectItem>
                        <SelectItem value="today">{t("search.date.today")}</SelectItem>
                        <SelectItem value="week">{t("search.date.week")}</SelectItem>
                        <SelectItem value="month">{t("search.date.month")}</SelectItem>
                        <SelectItem value="year">{t("search.date.year")}</SelectItem>
                        <SelectSeparator />
                        <SelectItem value="custom">{t("search.date.custom")}</SelectItem>
                    </SelectContent>
                </Select>
            </div>
            {dateMode === "custom" ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted-foreground">
                    <span className="max-sm:w-full">{t("search.date.between")}</span>
                    <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                        <Input
                            type="date"
                            name="from"
                            aria-label={t("search.from")}
                            defaultValue={from}
                            max={to || undefined}
                            onChange={(event) => setDay("from", event.target.value)}
                            className="h-8 min-w-0 flex-1 text-foreground sm:w-auto sm:flex-none"
                        />
                        <span>{t("search.date.and")}</span>
                        <Input
                            type="date"
                            name="to"
                            aria-label={t("search.to")}
                            defaultValue={to}
                            min={from || undefined}
                            onChange={(event) => setDay("to", event.target.value)}
                            className="h-8 min-w-0 flex-1 text-foreground sm:w-auto sm:flex-none"
                        />
                    </div>
                </div>
            ) : null}
        </form>
    )
}

/**
 * Search line for video lists: free text (`q`, where `#words` act as tags), removable `?tag=` tokens, and an upload date
 * menu with presets or a custom `from`/`to` range. It only edits the URL; the server page reads the same params, so
 * results stay server-rendered and linkable.
 */
export function VideoSearchBar(props: { admin?: boolean; className?: string }) {
    return (
        <Suspense fallback={null}>
            <SearchBarInner {...props} />
        </Suspense>
    )
}
