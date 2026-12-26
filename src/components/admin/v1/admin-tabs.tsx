"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Tabs } from "@/components/ui/tabs"
import { isAdminTab, ROUTES, type AdminTab } from "@/lib/routes"

function tabFromPathname(pathname: string): AdminTab {
    const match = /^\/admin\/([^/]+)\/?$/.exec(pathname)
    if (match && isAdminTab(match[1])) return match[1]
    return "videos"
}

/** Syncs the `/admin` tab selection with browser history (`pushState` and `popstate`) so each tab remains deep-linkable. */
export function AdminTabs({
    initialTab,
    children,
}: {
    initialTab: AdminTab
    children: ReactNode
}) {
    const [tab, setTab] = useState<AdminTab>(initialTab)

    useEffect(() => {
        const onPopState = () => {
            setTab(tabFromPathname(window.location.pathname))
        }
        window.addEventListener("popstate", onPopState)
        return () => window.removeEventListener("popstate", onPopState)
    }, [])

    const handleValueChange = (value: string) => {
        if (!isAdminTab(value)) return
        setTab(value)
        const nextPath = ROUTES.adminTab(value)
        if (window.location.pathname !== nextPath) {
            // Keeps the Videos tab search in the URL, so the search box still matches the server-filtered table on return.
            window.history.pushState(null, "", `${nextPath}${window.location.search}`)
        }
    }

    return (
        <Tabs value={tab} onValueChange={handleValueChange} className="border-t pt-10">
            {children}
        </Tabs>
    )
}
