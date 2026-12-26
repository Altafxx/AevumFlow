export const ADMIN_TABS = ["videos", "folders", "users", "banned", "queue", "trash", "audit", "settings"] as const
export type AdminTab = (typeof ADMIN_TABS)[number]

/** Type guard checking whether a string is a valid `/admin/<tab>` segment. */
export function isAdminTab(value: string): value is AdminTab {
    return (ADMIN_TABS as readonly string[]).includes(value)
}

/**
 * Single source of truth for all application URL routes.
 * Import `ROUTES` instead of hardcoding path strings in links, redirects, and revalidations.
 */
export const ROUTES = {
    landing: "/",
    docs: "/docs",
    home: "/home",
    explore: "/explore",
    upload: "/upload",
    uploadApi: "/api/upload",
    folders: "/folders",
    trash: "/trash",
    workspace: "/workspace",
    workspaceContent: "/workspace/content",
    workspaceAudit: "/workspace/audit",
    settings: "/settings",
    apiKeys: "/api-keys",
    statistics: "/statistics",
    workspaceStatistics: "/statistics/workspace",
    admin: "/admin",
    adminTab: (tab: AdminTab) => `/admin/${tab}`,
    adminStatistics: "/admin/statistics",
    adminLogin: "/admin/login",
    login: "/login",
    signOut: "/signout",
    register: "/register",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    verifyEmail: "/verify-email",
    setup: "/setup",

    video: (publicId: string) => `/${publicId}`,
    folder: (publicId: string) => `/folders/${publicId}`,
    profile: (username: string) => `/u/${encodeURIComponent(username)}`,
    avatar: (userId: string, version?: string | number) => {
        const base = `/avatars/${encodeURIComponent(userId)}`
        return version ? `${base}?v=${encodeURIComponent(String(version))}` : base
    },
    invite: (token: string) => `/invite/${token}`,
    loginFrom: (from: string) => `/login?from=${encodeURIComponent(from)}`,
    adminLoginFrom: (from: string) => `/admin/login?from=${encodeURIComponent(from)}`,
    verifyEmailStatus: (status: string) => `/verify-email?status=${encodeURIComponent(status)}`,
    preview: (publicId: string, kind: "thumbnail" | "gif" | "video", version?: string) => {
        const base = `/previews/${publicId}?kind=${kind}`
        return version ? `${base}&v=${encodeURIComponent(version)}` : base
    },
} as const
