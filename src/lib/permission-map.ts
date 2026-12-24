import { Permission as PrismaPermission, Role as PrismaRole } from "@/generated/prisma/enums"

/** Site roles, from the Prisma enum. Use `Role.VIEWER` etc. instead of string literals. */
export const Role = PrismaRole
export type Role = (typeof Role)[keyof typeof Role]

/** Permissions, from the Prisma enum. Use `Permission.VIDEO_READ` etc. instead of string literals. */
export const Permission = PrismaPermission
export type Permission = (typeof Permission)[keyof typeof Permission]

export const ROLES = [Role.SUPER_ADMIN, Role.ADMIN, Role.USER, Role.VIEWER] as const

export const PERMISSIONS = [
    Permission.VIDEO_CREATE,
    Permission.VIDEO_READ,
    Permission.VIDEO_UPDATE,
    Permission.VIDEO_DELETE,
    Permission.FOLDER_CREATE,
    Permission.FOLDER_READ,
    Permission.FOLDER_UPDATE,
    Permission.FOLDER_DELETE,
] as const

const ALL_PERMISSIONS = PERMISSIONS

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
    [Role.SUPER_ADMIN]: ALL_PERMISSIONS,
    [Role.ADMIN]: ALL_PERMISSIONS,
    [Role.USER]: [
        Permission.VIDEO_CREATE,
        Permission.VIDEO_READ,
        Permission.VIDEO_UPDATE,
        Permission.VIDEO_DELETE,
        Permission.FOLDER_CREATE,
        Permission.FOLDER_READ,
        Permission.FOLDER_UPDATE,
        Permission.FOLDER_DELETE,
    ],
    [Role.VIEWER]: [Permission.VIDEO_READ, Permission.FOLDER_READ],
}

const ANONYMOUS_PERMISSIONS: readonly Permission[] = [Permission.VIDEO_READ, Permission.FOLDER_READ]

/** Checks whether a site role grants `permission`, falling back to read-only anonymous permissions when unset. */
export function roleHasPermission(role: Role | null | undefined, permission: Permission) {
    const permissions = role && ROLE_PERMISSIONS[role] ? ROLE_PERMISSIONS[role] : ANONYMOUS_PERMISSIONS
    return permissions.includes(permission)
}

const ROLE_RANK: Record<Role, number> = {
    [Role.VIEWER]: 0,
    [Role.USER]: 1,
    [Role.ADMIN]: 2,
    [Role.SUPER_ADMIN]: 3,
}

/** Type guard checking whether a string is a valid site `Role` enum value. */
export function isRole(value: string): value is Role {
    return (ROLES as readonly string[]).includes(value)
}

/** Returns true if the role is a staff role (`SUPER_ADMIN` or `ADMIN`) with access to `/admin`. */
export function isStaffRole(role: Role | null | undefined) {
    return role === Role.SUPER_ADMIN || role === Role.ADMIN
}

/** Returns true if the role can view personal `/statistics` (signed-in `USER` and staff roles, excluding guests/viewers). */
export function hasOwnStatistics(role: Role | null | undefined) {
    return role === Role.USER || isStaffRole(role)
}

/** Returns true if the role is `SUPER_ADMIN`. */
export function isSuperAdminRole(role: Role | null | undefined) {
    return role === Role.SUPER_ADMIN
}

/** Returns all site roles at or below `role`, ordered from lowest to highest rank. */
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

/** A staff account can ban or unban accounts strictly below their own role (never equal, higher, or `SUPER_ADMIN`). */
export function canBanUser(actorRole: Role, targetRole: Role) {
    if (!isStaffRole(actorRole)) return false
    return ROLE_RANK[targetRole] < ROLE_RANK[actorRole]
}

/** Formats a site role for UI display, defaulting to `"Guest"` when unset. */
export function formatRole(role: Role | null | undefined) {
    switch (role) {
        case Role.SUPER_ADMIN:
            return "Super admin"
        case Role.ADMIN:
            return "Admin"
        case Role.USER:
            return "User"
        case Role.VIEWER:
            return "Viewer"
        default:
            return "Guest"
    }
}
