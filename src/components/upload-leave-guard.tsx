"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { LoaderPinwheel } from "lucide-react"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { hasActiveUpload, subscribeActiveUploads } from "@/lib/active-upload"

/** Guards against accidental tab unload or in-app navigation while a video upload is active, showing a status pill and leave confirmation dialog. */
export function UploadLeaveGuard() {
    const { t } = useI18n()
    const router = useRouter()
    const [active, setActive] = useState(false)
    const [pendingHref, setPendingHref] = useState<string | null>(null)

    useEffect(() => subscribeActiveUploads(setActive), [])

    useEffect(() => {
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!hasActiveUpload()) return
            event.preventDefault()
            event.returnValue = ""
        }
        window.addEventListener("beforeunload", onBeforeUnload)
        return () => window.removeEventListener("beforeunload", onBeforeUnload)
    }, [])

    useEffect(() => {
        if (!active) return

        const onClick = (event: MouseEvent) => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            const target = event.target
            if (!(target instanceof Element)) return
            const anchor = target.closest("a")
            if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return
            const rawHref = anchor.getAttribute("href")
            if (!rawHref || rawHref.startsWith("#")) return

            let url: URL
            try {
                url = new URL(anchor.href, window.location.href)
            } catch {
                return
            }
            if (url.origin !== window.location.origin) return
            if (url.pathname === window.location.pathname && url.search === window.location.search) return

            event.preventDefault()
            event.stopPropagation()
            setPendingHref(`${url.pathname}${url.search}${url.hash}`)
        }

        document.addEventListener("click", onClick, true)
        return () => document.removeEventListener("click", onClick, true)
    }, [active])

    return (
        <>
            {active ? (
                <div role="status" className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm shadow-lg">
                    <LoaderPinwheel className="h-4 w-4 animate-spin" />
                    <span>{t("auth.uploadGuard.status")}</span>
                </div>
            ) : null}
            <Dialog open={pendingHref !== null} onOpenChange={(open) => { if (!open) setPendingHref(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("auth.uploadGuard.title")}</DialogTitle>
                        <DialogDescription>
                            {t("auth.uploadGuard.body")}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPendingHref(null)}>
                            {t("auth.uploadGuard.stay")}
                        </Button>
                        <Button
                            type="button"
                            onClick={() => {
                                const href = pendingHref
                                setPendingHref(null)
                                if (href) router.push(href)
                            }}
                        >
                            {t("auth.uploadGuard.leave")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
