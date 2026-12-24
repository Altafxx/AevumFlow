import { WorkspaceRole as PrismaWorkspaceRole } from "@/generated/prisma/enums"

/** Workspace roles, from the Prisma enum. Use `WorkspaceRole.OWNER` etc. instead of string literals. */
export const WorkspaceRole = PrismaWorkspaceRole
export type WorkspaceRole = (typeof WorkspaceRole)[keyof typeof WorkspaceRole]

export const WORKSPACE_ROLES = [WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER, WorkspaceRole.VIEWER] as const

export const WORKSPACE_PERMISSIONS = [
    "CONTENT_CREATE",
    "CONTENT_MANAGE_ANY",
    "MEMBER_MANAGE",
    "INVITE_MANAGE",
    "WORKSPACE_RENAME",
    "WORKSPACE_DELETE",
    "STATISTICS_VIEW",
] as const
export type WorkspacePermission = (typeof WORKSPACE_PERMISSIONS)[number]

const WORKSPACE_ROLE_PERMISSIONS: Record<WorkspaceRole, readonly WorkspacePermission[]> = {
    [WorkspaceRole.OWNER]: WORKSPACE_PERMISSIONS,
    [WorkspaceRole.ADMIN]: ["CONTENT_CREATE", "CONTENT_MANAGE_ANY", "MEMBER_MANAGE", "INVITE_MANAGE", "WORKSPACE_RENAME", "STATISTICS_VIEW"],
    [WorkspaceRole.MEMBER]: ["CONTENT_CREATE"],
    [WorkspaceRole.VIEWER]: [],
}

const WORKSPACE_ROLE_RANK: Record<WorkspaceRole, number> = {
    [WorkspaceRole.VIEWER]: 0,
    [WorkspaceRole.MEMBER]: 1,
    [WorkspaceRole.ADMIN]: 2,
    [WorkspaceRole.OWNER]: 3,
}

/** Type guard checking whether a string is a valid `WorkspaceRole` enum value. */
export function isWorkspaceRole(value: string): value is WorkspaceRole {
    return (WORKSPACE_ROLES as readonly string[]).includes(value)
}

/** Returns true if the given workspace role grants `permission` (false for null/undefined). */
export function workspaceRoleHas(role: WorkspaceRole | null | undefined, permission: WorkspacePermission) {
    return role ? WORKSPACE_ROLE_PERMISSIONS[role].includes(permission) : false
}

/** Roles an inviter or manager may hand out. OWNER is never assignable: a workspace has exactly one. */
export function assignableWorkspaceRoles(actorRole: WorkspaceRole | null | undefined): WorkspaceRole[] {
    if (!actorRole || !workspaceRoleHas(actorRole, "INVITE_MANAGE")) return []
    const ceiling = WORKSPACE_ROLE_RANK[actorRole]
    return WORKSPACE_ROLES
        .filter((role) => role !== WorkspaceRole.OWNER && WORKSPACE_ROLE_RANK[role] <= ceiling)
        .sort((left, right) => WORKSPACE_ROLE_RANK[left] - WORKSPACE_ROLE_RANK[right])
}

/** A manager can change members below their role, up to and including their own role. */
export function canChangeWorkspaceRole(actorRole: WorkspaceRole, targetRole: WorkspaceRole, nextRole: WorkspaceRole) {
    if (!workspaceRoleHas(actorRole, "MEMBER_MANAGE")) return false
    if (nextRole === WorkspaceRole.OWNER || targetRole === WorkspaceRole.OWNER) return false
    if (WORKSPACE_ROLE_RANK[targetRole] >= WORKSPACE_ROLE_RANK[actorRole]) return false
    return WORKSPACE_ROLE_RANK[nextRole] <= WORKSPACE_ROLE_RANK[actorRole]
}

/** Returns true if an actor with `MEMBER_MANAGE` outranks the target member and may remove them. */
export function canRemoveWorkspaceMember(actorRole: WorkspaceRole, targetRole: WorkspaceRole) {
    if (!workspaceRoleHas(actorRole, "MEMBER_MANAGE")) return false
    return WORKSPACE_ROLE_RANK[targetRole] < WORKSPACE_ROLE_RANK[actorRole]
}

/** Formats a workspace role for UI display, defaulting to `"Viewer"` when unset. */
export function formatWorkspaceRole(role: WorkspaceRole | null | undefined) {
    switch (role) {
        case WorkspaceRole.OWNER:
            return "Owner"
        case WorkspaceRole.ADMIN:
            return "Admin"
        case WorkspaceRole.MEMBER:
            return "Member"
        default:
            return "Viewer"
    }
}
