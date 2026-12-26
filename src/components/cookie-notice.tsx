"use client"

import Link from "next/link"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/components/i18n-provider"
import { COOKIE_NOTICE_SEEN, COOKIE_NOTICE_STORAGE_KEY } from "@/lib/cookie-notice"
import { ROUTES } from "@/lib/routes"

const NOTICE_EVENT = "aevumflow-cookie-notice"

/** Subscribes to same-tab dismissals and to the notice key changing in another tab. */
function subscribe(onChange: () => void) {
    window.addEventListener("storage", onChange)
    window.addEventListener(NOTICE_EVENT, onChange)
    return () => {
        window.removeEventListener("storage", onChange)
        window.removeEventListener(NOTICE_EVENT, onChange)
    }
}

/** True until this browser has dismissed the notice. Storage errors still show the notice. */
function noticePending() {
    try {
        return window.localStorage.getItem(COOKIE_NOTICE_STORAGE_KEY) !== COOKIE_NOTICE_SEEN
    } catch {
        return true
    }
}

/** The server cannot read localStorage, so the notice appears after hydration. */
function serverNoticePending() {
    return false
}

/** Tells visitors which essential cookies the site uses, and stays dismissed in this browser. */
export function CookieNotice() {
    const { t } = useI18n()
    const pending = useSyncExternalStore(subscribe, noticePending, serverNoticePending)
    const [hiddenThisVisit, setHiddenThisVisit] = useState(false)
    const visible = pending && !hiddenThisVisit
    const noticeRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (!visible) return
        const node = noticeRef.current
        if (!node) return
        const previous = document.body.style.paddingBottom
        const apply = () => {
            document.body.style.paddingBottom = `${node.offsetHeight}px`
        }
        apply()
        const observer = new ResizeObserver(apply)
        observer.observe(node)
        return () => {
            observer.disconnect()
            document.body.style.paddingBottom = previous
        }
    }, [visible])

    if (!visible) return null

    function dismiss() {
        try {
            window.localStorage.setItem(COOKIE_NOTICE_STORAGE_KEY, COOKIE_NOTICE_SEEN)
            window.dispatchEvent(new Event(NOTICE_EVENT))
        } catch {
            setHiddenThisVisit(true)
        }
    }

    return (
        <div
            ref={noticeRef}
            role="region"
            aria-label={t("cookies.noticeLabel")}
            className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-4 backdrop-blur-xl sm:px-6"
        >
            <div className="container mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-3xl text-sm leading-relaxed text-foreground">
                    {t("cookies.notice")}{" "}
                    <Link
                        href={`${ROUTES.docs}/user#cookies`}
                        className="underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {t("cookies.details")}
                    </Link>
                </p>
                <Button type="button" onClick={dismiss}>
                    {t("cookies.dismiss")}
                </Button>
            </div>
        </div>
    )
}
