"use client"

import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react"

const FOCUSABLE = 'a[href], button:not([disabled])'

/** Manages accessible dropdown menu state, outside-click dismissal, Escape handling, and arrow-key focus navigation. */
export function useMenu() {
    const [open, setOpen] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const menuRef = useRef<HTMLDivElement>(null)

    const close = useCallback((returnFocus = false) => {
        setOpen(false)
        if (returnFocus) triggerRef.current?.focus()
    }, [])

    useEffect(() => {
        if (!open) return
        const onPointerDown = (event: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
        }
        const onKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key !== "Escape") return
            event.preventDefault()
            close(true)
        }
        document.addEventListener("mousedown", onPointerDown)
        document.addEventListener("keydown", onKeyDown)
        menuRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
        return () => {
            document.removeEventListener("mousedown", onPointerDown)
            document.removeEventListener("keydown", onKeyDown)
        }
    }, [open, close])

    const onMenuKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
        const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
        if (items.length === 0) return
        event.preventDefault()
        const index = items.indexOf(document.activeElement as HTMLElement)
        const next =
            event.key === "Home" ? 0
                : event.key === "End" ? items.length - 1
                    : event.key === "ArrowDown" ? (index + 1) % items.length
                        : (index - 1 + items.length) % items.length
        items[next]?.focus()
    }

    const onRootBlur = (event: FocusEvent<HTMLElement>) => {
        if (!open) return
        if (event.relatedTarget && rootRef.current?.contains(event.relatedTarget as Node)) return
        if (event.relatedTarget) setOpen(false)
    }

    const toggle = useCallback(() => setOpen((value) => !value), [])

    return { open, close, toggle, rootRef, menuRef, triggerRef, onMenuKeyDown, onRootBlur }
}
