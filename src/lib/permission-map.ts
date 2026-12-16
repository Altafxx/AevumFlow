export const ROLES = ["SUPER_ADMIN", "ADMIN", "USER", "GUEST"] as const
export type Role = (typeof ROLES)[number]

export const PERMISSIONS = [
    "VIDEO_CREATE",
    "VIDEO_READ",
    "VIDEO_UPDATE",
    "VIDEO_DELETE",
    "FOLDER_CREATE",
    "FOLDER_READ",
    "FOLDER_UPDATE",
    "FOLDER_DELETE",
] as const
export type Permission = (typeof PERMISSIONS)[number]

const ALL_PERMISSIONS = PERMISSIONS

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
    SUPER_ADMIN: ALL_PERMISSIONS,
    ADMIN: ALL_PERMISSIONS,
    USER: [
        "VIDEO_CREATE",
        "VIDEO_READ",
        "VIDEO_UPDATE",
        "VIDEO_DELETE",
        "FOLDER_CREATE",
        "FOLDER_READ",
        "FOLDER_UPDATE",
        "FOLDER_DELETE",
    ],
    GUEST: ["VIDEO_READ", "FOLDER_READ"],
}

export function roleHasPermission(role: Role | null | undefined, permission: Permission) {
    const effective = role && ROLE_PERMISSIONS[role] ? role : "GUEST"
    return ROLE_PERMISSIONS[effective].includes(permission)
}

export function isStaffRole(role: Role | null | undefined) {
    return role === "SUPER_ADMIN" || role === "ADMIN"
}

export function formatRole(role: Role | null | undefined) {
    switch (role) {
        case "SUPER_ADMIN":
            return "Super admin"
        case "ADMIN":
            return "Admin"
        case "USER":
            return "User"
        default:
            return "Guest"
    }
}
