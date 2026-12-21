export const WORKSPACE_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number]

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
    OWNER: WORKSPACE_PERMISSIONS,
    ADMIN: ["CONTENT_CREATE", "CONTENT_MANAGE_ANY", "MEMBER_MANAGE", "INVITE_MANAGE", "WORKSPACE_RENAME", "STATISTICS_VIEW"],
    MEMBER: ["CONTENT_CREATE"],
    VIEWER: [],
}

const WORKSPACE_ROLE_RANK: Record<WorkspaceRole, number> = {
    VIEWER: 0,
    MEMBER: 1,
    ADMIN: 2,
    OWNER: 3,
}

export function isWorkspaceRole(value: string): value is WorkspaceRole {
    return (WORKSPACE_ROLES as readonly string[]).includes(value)
}

export function workspaceRoleHas(role: WorkspaceRole | null | undefined, permission: WorkspacePermission) {
    return role ? WORKSPACE_ROLE_PERMISSIONS[role].includes(permission) : false
}

/** Roles an inviter or manager may hand out. OWNER is never assignable: a workspace has exactly one. */
export function assignableWorkspaceRoles(actorRole: WorkspaceRole | null | undefined): WorkspaceRole[] {
    if (!actorRole || !workspaceRoleHas(actorRole, "INVITE_MANAGE")) return []
    const ceiling = WORKSPACE_ROLE_RANK[actorRole]
    return WORKSPACE_ROLES
        .filter((role) => role !== "OWNER" && WORKSPACE_ROLE_RANK[role] <= ceiling)
        .sort((left, right) => WORKSPACE_ROLE_RANK[left] - WORKSPACE_ROLE_RANK[right])
}

/** A manager can change members below their role, up to and including their own role. */
export function canChangeWorkspaceRole(actorRole: WorkspaceRole, targetRole: WorkspaceRole, nextRole: WorkspaceRole) {
    if (!workspaceRoleHas(actorRole, "MEMBER_MANAGE")) return false
    if (nextRole === "OWNER" || targetRole === "OWNER") return false
    if (WORKSPACE_ROLE_RANK[targetRole] >= WORKSPACE_ROLE_RANK[actorRole]) return false
    return WORKSPACE_ROLE_RANK[nextRole] <= WORKSPACE_ROLE_RANK[actorRole]
}

export function canRemoveWorkspaceMember(actorRole: WorkspaceRole, targetRole: WorkspaceRole) {
    if (!workspaceRoleHas(actorRole, "MEMBER_MANAGE")) return false
    return WORKSPACE_ROLE_RANK[targetRole] < WORKSPACE_ROLE_RANK[actorRole]
}

export function formatWorkspaceRole(role: WorkspaceRole | null | undefined) {
    switch (role) {
        case "OWNER":
            return "Owner"
        case "ADMIN":
            return "Admin"
        case "MEMBER":
            return "Member"
        default:
            return "Viewer"
    }
}
