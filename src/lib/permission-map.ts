export const ROLES = ["SUPER_ADMIN", "ADMIN", "USER", "VIEWER"] as const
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
    VIEWER: ["VIDEO_READ", "FOLDER_READ"],
}

const ANONYMOUS_PERMISSIONS: readonly Permission[] = ["VIDEO_READ", "FOLDER_READ"]

export function roleHasPermission(role: Role | null | undefined, permission: Permission) {
    const permissions = role && ROLE_PERMISSIONS[role] ? ROLE_PERMISSIONS[role] : ANONYMOUS_PERMISSIONS
    return permissions.includes(permission)
}

const ROLE_RANK: Record<Role, number> = {
    VIEWER: 0,
    USER: 1,
    ADMIN: 2,
    SUPER_ADMIN: 3,
}

export function isRole(value: string): value is Role {
    return (ROLES as readonly string[]).includes(value)
}

export function isStaffRole(role: Role | null | undefined) {
    return role === "SUPER_ADMIN" || role === "ADMIN"
}

export function hasOwnStatistics(role: Role | null | undefined) {
    return role === "USER" || isStaffRole(role)
}

export function isSuperAdminRole(role: Role | null | undefined) {
    return role === "SUPER_ADMIN"
}

export function rolesUpTo(role: Role): Role[] {
    const ceiling = ROLE_RANK[role]
    return [...ROLES].sort((left, right) => ROLE_RANK[left] - ROLE_RANK[right]).filter((item) => ROLE_RANK[item] <= ceiling)
}

/** A staff account can set a lower account to any role up to and including their own. */
export function canChangeUserRole(actorRole: Role, targetRole: Role, nextRole: Role) {
    if (!isStaffRole(actorRole)) return false
    if (ROLE_RANK[targetRole] >= ROLE_RANK[actorRole]) return false
    return ROLE_RANK[nextRole] <= ROLE_RANK[actorRole]
}

export function formatRole(role: Role | null | undefined) {
    switch (role) {
        case "SUPER_ADMIN":
            return "Super admin"
        case "ADMIN":
            return "Admin"
        case "USER":
            return "User"
        case "VIEWER":
            return "Viewer"
        default:
            return "Guest"
    }
}
