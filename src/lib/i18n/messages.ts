export const LOCALE_COOKIE = "aevumflow_locale"
export const LOCALE_STORAGE_KEY = "aevumflow_locale"

export const SUPPORTED_LOCALES = ["en", "ms"] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = "en"

export const LOCALE_LABELS: Record<Locale, { short: string; name: string }> = {
    en: { short: "EN", name: "English" },
    ms: { short: "BM", name: "Bahasa Melayu" },
}

/** Type guard checking whether a value is one of the supported locale codes (`"en"` or `"ms"`). */
export function isLocale(value: unknown): value is Locale {
    return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

/** Normalizes a locale string or BCP 47 tag (such as `"ms-MY"`) to a supported `Locale`, falling back to `DEFAULT_LOCALE`. */
export function resolveLocale(value: unknown): Locale {
    if (typeof value !== "string") return DEFAULT_LOCALE
    const normalized = value.trim().toLowerCase()
    if (normalized === "ms" || normalized.startsWith("ms-")) return "ms"
    if (normalized === "en" || normalized.startsWith("en-")) return "en"
    return DEFAULT_LOCALE
}

const en = {
    "nav.home": "Home",
    "nav.explore": "Explore",
    "nav.docs": "Docs",
    "nav.upload": "Upload",
    "nav.signIn": "Sign in",
    "nav.signUp": "Sign up",
    "nav.signOut": "Sign out",
    "nav.menu": "Menu",

    "menu.viewProfile": "View your profile",
    "menu.accountSettings": "Account settings",
    "menu.apiKeys": "API keys",
    "menu.yourStatistics": "Your statistics",
    "menu.workspace": "Workspace",
    "menu.settings": "Settings",
    "menu.folders": "Folders",
    "menu.trash": "Trash",
    "menu.statistics": "Statistics",
    "menu.admin": "Admin",
    "menu.adminPanel": "Admin panel",
    "menu.theme": "Theme",
    "menu.language": "Language",

    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.delete": "Delete",
    "common.edit": "Edit",
    "common.restore": "Restore",
    "common.revoke": "Revoke",
    "common.loading": "Loading...",
    "common.search": "Search",

    "settings.title": "Settings",
    "settings.privacy": "Privacy",
    "settings.privateAccount": "Private account",
    "settings.activeSessions": "Active sessions",
} as const

export type TranslationKey = keyof typeof en

const ms: Record<TranslationKey, string> = {
    "nav.home": "Utama",
    "nav.explore": "Teroka",
    "nav.docs": "Dokumentasi",
    "nav.upload": "Muat naik",
    "nav.signIn": "Log masuk",
    "nav.signUp": "Daftar",
    "nav.signOut": "Log keluar",
    "nav.menu": "Menu",

    "menu.viewProfile": "Lihat profil anda",
    "menu.accountSettings": "Tetapan akaun",
    "menu.apiKeys": "Kunci API",
    "menu.yourStatistics": "Statistik anda",
    "menu.workspace": "Ruang kerja",
    "menu.settings": "Tetapan",
    "menu.folders": "Folder",
    "menu.trash": "Sampah",
    "menu.statistics": "Statistik",
    "menu.admin": "Pentadbir",
    "menu.adminPanel": "Panel pentadbir",
    "menu.theme": "Tema",
    "menu.language": "Bahasa",

    "common.save": "Simpan",
    "common.cancel": "Batal",
    "common.delete": "Padam",
    "common.edit": "Sunting",
    "common.restore": "Pulihkan",
    "common.revoke": "Batalkan",
    "common.loading": "Memuatkan...",
    "common.search": "Cari",

    "settings.title": "Tetapan",
    "settings.privacy": "Privasi",
    "settings.privateAccount": "Akaun peribadi",
    "settings.activeSessions": "Sesi aktif",
}

export const MESSAGES: Record<Locale, Record<TranslationKey, string>> = { en, ms }

/** Looks up a message by key for the given locale (falling back to `DEFAULT_LOCALE`) and interpolates `{token}` placeholders. */
export function translate(
    locale: Locale,
    key: TranslationKey,
    params?: Record<string, string | number>,
): string {
    const template = MESSAGES[locale]?.[key] ?? MESSAGES[DEFAULT_LOCALE][key]
    if (!params) return template
    return template.replace(/\{(\w+)\}/g, (_, token: string) =>
        token in params ? String(params[token]) : `{${token}}`,
    )
}
