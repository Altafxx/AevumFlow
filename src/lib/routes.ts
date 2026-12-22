/**
 * Single source of truth for all application URL routes.
 * Import `ROUTES` instead of hardcoding path strings in links, redirects, and revalidations.
 */
export const ROUTES = {
    landing: "/",
    home: "/home",
    explore: "/explore",
    upload: "/upload",
    folders: "/folders",
    workspace: "/workspace",
    settings: "/settings",
    apiKeys: "/api-keys",
    statistics: "/statistics",
    workspaceStatistics: "/statistics/workspace",
    admin: "/admin",
    adminStatistics: "/admin/statistics",
    adminLogin: "/admin/login",
    login: "/login",
    register: "/register",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    verifyEmail: "/verify-email",
    setup: "/setup",

    video: (publicId: string) => `/${publicId}`,
    folder: (publicId: string) => `/folders/${publicId}`,
    invite: (token: string) => `/invite/${token}`,
    preview: (publicId: string, kind: "thumbnail" | "gif" | "video", version?: string) => {
        const base = `/previews/${publicId}?kind=${kind}`
        return version ? `${base}&v=${encodeURIComponent(version)}` : base
    },
} as const
