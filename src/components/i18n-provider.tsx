"use client"

import {
    DEFAULT_LOCALE,
    isLocale,
    LOCALE_COOKIE,
    LOCALE_STORAGE_KEY,
    translate,
    type Locale,
    type TranslationKey,
} from "@/lib/i18n/messages"
import { useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

type I18nContextValue = {
    locale: Locale
    setLocale: (next: Locale) => void
    t: (key: TranslationKey, params?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue>({
    locale: DEFAULT_LOCALE,
    setLocale: () => undefined,
    t: (key, params) => translate(DEFAULT_LOCALE, key, params),
})

function writeLocaleCookie(locale: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=31536000; samesite=lax`
}

/** Provides client-side locale state and translation helpers, syncing preference changes to localStorage and the locale cookie. */
export function I18nProvider({
    initialLocale,
    children,
}: {
    initialLocale: Locale
    children: React.ReactNode
}) {
    const router = useRouter()
    const [locale, setLocaleState] = useState<Locale>(initialLocale)

    const setLocale = useCallback(
        (next: Locale) => {
            if (!isLocale(next)) return
            setLocaleState(next)
            try {
                window.localStorage.setItem(LOCALE_STORAGE_KEY, next)
            } catch {
                // Ignore storage errors in private browsing
            }
            writeLocaleCookie(next)
            document.documentElement.lang = next
            router.refresh()
        },
        [router],
    )

    useEffect(() => {
        try {
            const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
            if (isLocale(stored) && stored !== initialLocale) {
                writeLocaleCookie(stored)
                document.documentElement.lang = stored
                // eslint-disable-next-line react-hooks/set-state-in-effect
                setLocaleState(stored)
                router.refresh()
            } else {
                window.localStorage.setItem(LOCALE_STORAGE_KEY, initialLocale)
            }
        } catch {
            // Ignore storage errors
        }
    }, [initialLocale, router])

    const value = useMemo<I18nContextValue>(
        () => ({
            locale,
            setLocale,
            t: (key, params) => translate(locale, key, params),
        }),
        [locale, setLocale],
    )

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/** Returns the current locale, locale setter, and `t` translation function from `I18nProvider`. */
export function useI18n() {
    return useContext(I18nContext)
}
