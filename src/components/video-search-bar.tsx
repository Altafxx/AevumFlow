"use client"

import { Suspense, useEffect, useRef, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Search, X } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { TagText } from "@/components/tags-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MAX_SEARCH_LENGTH } from "@/lib/video-search"
import { cn } from "@/lib/utils"

const TYPING_DELAY_MS = 350
const SEARCH_KEYS = ["q", "tag", "from", "to", "tz"] as const

function SearchBarInner({ admin, className }: { admin?: boolean; className?: string }) {
    const { t } = useI18n()
    const router = useRouter()
    const pathname = usePathname()
    const params = useSearchParams()
    const [pending, startTransition] = useTransition()
    const form = useRef<HTMLFormElement>(null)
    const typing = useRef<ReturnType<typeof setTimeout> | null>(null)

    const q = params.get("q") ?? ""
    const from = params.get("from") ?? ""
    const to = params.get("to") ?? ""
    const tags = params.getAll("tag")
    const active = Boolean(q.trim() || from || to || tags.length > 0)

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

    const clear = () => {
        if (typing.current) clearTimeout(typing.current)
        // The fields are uncontrolled, and this render's params still hold the old search, so empty them directly.
        for (const field of form.current?.querySelectorAll("input") ?? []) field.value = ""
        navigate((next) => SEARCH_KEYS.forEach((key) => next.delete(key)))
    }

    return (
        <div className={cn("flex flex-col gap-3", className)} aria-busy={pending}>
            <form
                ref={form}
                role="search"
                aria-label={t("search.label")}
                className="flex flex-col gap-3 lg:flex-row lg:items-end"
                onSubmit={(event) => {
                    event.preventDefault()
                    const value = new FormData(event.currentTarget).get("q")
                    setText(typeof value === "string" ? value : "", 0)
                }}
            >
                <label className="relative flex-1">
                    <span className="sr-only">{t("search.label")}</span>
                    <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="search"
                        name="q"
                        defaultValue={q}
                        maxLength={MAX_SEARCH_LENGTH}
                        placeholder={admin ? t("search.placeholderAdmin") : t("search.placeholder")}
                        onChange={(event) => setText(event.target.value)}
                        className="pl-9"
                    />
                </label>
                <div className="flex flex-wrap items-end gap-3">
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        {t("search.from")}
                        <Input
                            type="date"
                            name="from"
                            defaultValue={from}
                            max={to || undefined}
                            onChange={(event) => setDay("from", event.target.value)}
                            className="w-40"
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        {t("search.to")}
                        <Input
                            type="date"
                            name="to"
                            defaultValue={to}
                            min={from || undefined}
                            onChange={(event) => setDay("to", event.target.value)}
                            className="w-40"
                        />
                    </label>
                    {active ? (
                        <Button type="button" variant="ghost" onClick={clear}>
                            <X />
                            {t("search.clear")}
                        </Button>
                    ) : null}
                </div>
            </form>
            {tags.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                        <li key={tag}>
                            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-sm font-medium">
                                <TagText name={tag} />
                                <button
                                    type="button"
                                    aria-label={t("explore.clearTag", { tag })}
                                    onClick={() => navigate((next) => {
                                        const rest = next.getAll("tag").filter((value) => value !== tag)
                                        next.delete("tag")
                                        rest.forEach((value) => next.append("tag", value))
                                    })}
                                    className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <X className="size-3.5" />
                                </button>
                            </span>
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    )
}

/**
 * Search box for video lists: free text (`q`, where `#words` act as tags), upload date range (`from`/`to`), and removable
 * `?tag=` chips. It only edits the URL; the server page reads the same params, so results stay server-rendered and linkable.
 */
export function VideoSearchBar(props: { admin?: boolean; className?: string }) {
    return (
        <Suspense fallback={null}>
            <SearchBarInner {...props} />
        </Suspense>
    )
}
