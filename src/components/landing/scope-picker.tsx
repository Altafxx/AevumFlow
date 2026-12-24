"use client"

import { useId, useState, type KeyboardEvent } from "react"

type Scope = "PUBLIC" | "WORKSPACE" | "FOLDER" | "PRIVATE"
type Group = "you" | "added" | "folder" | "workspace" | "outside"

const scopes: { value: Scope; name: string; audience: string; reaches: Group[] }[] = [
    { value: "PUBLIC", name: "Public", audience: "Anyone can watch, and the video is listed on Explore.", reaches: ["you", "added", "folder", "workspace", "outside"] },
    { value: "WORKSPACE", name: "Workspace", audience: "Everyone in the video's workspace can watch.", reaches: ["you", "folder", "workspace"] },
    { value: "FOLDER", name: "Folder", audience: "Only members who can open the video's folder can watch.", reaches: ["you", "folder"] },
    { value: "PRIVATE", name: "Private", audience: "Only you, plus anyone you add by user ID, even from outside the workspace.", reaches: ["you", "added"] },
]

const crowd: Group[] = [
    "you", "folder", "folder", "folder", "folder", "folder", "folder", "workspace", "workspace", "workspace",
    "workspace", "workspace", "workspace", "workspace", "workspace", "workspace", "workspace", "workspace", "workspace", "workspace",
    "outside", "outside", "outside", "outside", "added", "outside", "outside", "outside", "outside", "outside",
    "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside",
    "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside", "outside",
    "outside", "outside", "added", "outside", "outside", "outside", "outside", "outside", "outside", "outside",
]

/** Interactive landing-page demo illustrating how Public, Workspace, Folder, and Private video scopes affect audience reach. */
export function ScopePicker() {
    const [scope, setScope] = useState<Scope>("WORKSPACE")
    const groupId = useId()
    const current = scopes.find((item) => item.value === scope) ?? scopes[1]
    const watching = crowd.filter((group) => current.reaches.includes(group)).length

    function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0
        if (!step) return
        event.preventDefault()
        const index = scopes.findIndex((item) => item.value === scope)
        const next = scopes[(index + step + scopes.length) % scopes.length]
        setScope(next.value)
        document.getElementById(`${groupId}-${next.value}`)?.focus()
    }

    return (
        <div className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div
                    role="radiogroup"
                    aria-label="Video scope"
                    onKeyDown={onKeyDown}
                    className="inline-flex flex-wrap gap-1 rounded-full border bg-background/70 p-1 backdrop-blur"
                >
                    {scopes.map((item) => {
                        const checked = scope === item.value
                        return (
                            <button
                                key={item.value}
                                id={`${groupId}-${item.value}`}
                                type="button"
                                role="radio"
                                aria-checked={checked}
                                tabIndex={checked ? 0 : -1}
                                onClick={() => setScope(item.value)}
                                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                                    checked ? "bg-[#0E7C86] text-white" : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                {item.name}
                            </button>
                        )
                    })}
                </div>
                <p aria-live="polite" className="text-sm font-semibold tabular-nums">
                    {watching} of {crowd.length} can watch
                </p>
            </div>

            <div aria-hidden className="mt-6 grid w-full grid-cols-10 gap-2 sm:grid-cols-20 sm:gap-2.5">
                {crowd.map((group, index) => {
                    const lit = current.reaches.includes(group)
                    return (
                        <span
                            key={index}
                            className={[
                                "relative aspect-square rounded-full transition-all duration-300 motion-reduce:transition-none",
                                lit
                                    ? "bg-[#0E7C86] dark:bg-teal-400"
                                    : "bg-foreground/[0.07]",
                                group === "you" ? "ring-2 ring-[#F5A524] ring-offset-2 ring-offset-background" : "",
                                group === "added" ? "outline-dashed outline-2 outline-offset-2 outline-[#0E7C86]/60 dark:outline-teal-300/60" : "",
                            ].join(" ")}
                        />
                    )
                })}
            </div>

            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                <p className="max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
                    {current.audience}
                </p>
                <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-2">
                        <span aria-hidden className="h-2.5 w-2.5 rounded-full ring-2 ring-[#F5A524] ring-offset-1 ring-offset-background" />
                        You
                    </span>
                    <span className="inline-flex items-center gap-2">
                        <span aria-hidden className="h-2.5 w-2.5 rounded-full outline-dashed outline-2 outline-offset-1 outline-[#0E7C86]/60 dark:outline-teal-300/60" />
                        Added by user ID
                    </span>
                </p>
            </div>
        </div>
    )
}
