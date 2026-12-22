import { describe, expect, it } from "vitest"
import {
    WorkspaceRole,
    assignableWorkspaceRoles,
    canChangeWorkspaceRole,
    canRemoveWorkspaceMember,
    formatWorkspaceRole,
    isWorkspaceRole,
    workspaceRoleHas,
} from "@/lib/workspace-roles"

describe("workspaceRoleHas", () => {
    it("gives the owner every permission", () => {
        for (const permission of ["CONTENT_CREATE", "CONTENT_MANAGE_ANY", "MEMBER_MANAGE", "INVITE_MANAGE", "WORKSPACE_RENAME", "WORKSPACE_DELETE", "STATISTICS_VIEW"] as const) {
            expect(workspaceRoleHas(WorkspaceRole.OWNER, permission)).toBe(true)
        }
    })

    it("shows workspace statistics to owners and admins only", () => {
        expect(workspaceRoleHas(WorkspaceRole.ADMIN, "STATISTICS_VIEW")).toBe(true)
        expect(workspaceRoleHas(WorkspaceRole.MEMBER, "STATISTICS_VIEW")).toBe(false)
        expect(workspaceRoleHas(WorkspaceRole.VIEWER, "STATISTICS_VIEW")).toBe(false)
    })

    it("lets admins manage content and people but not delete the workspace", () => {
        expect(workspaceRoleHas(WorkspaceRole.ADMIN, "CONTENT_MANAGE_ANY")).toBe(true)
        expect(workspaceRoleHas(WorkspaceRole.ADMIN, "INVITE_MANAGE")).toBe(true)
        expect(workspaceRoleHas(WorkspaceRole.ADMIN, "WORKSPACE_RENAME")).toBe(true)
        expect(workspaceRoleHas(WorkspaceRole.ADMIN, "WORKSPACE_DELETE")).toBe(false)
    })

    it("lets members create content but not manage other people's items", () => {
        expect(workspaceRoleHas(WorkspaceRole.MEMBER, "CONTENT_CREATE")).toBe(true)
        expect(workspaceRoleHas(WorkspaceRole.MEMBER, "CONTENT_MANAGE_ANY")).toBe(false)
        expect(workspaceRoleHas(WorkspaceRole.MEMBER, "MEMBER_MANAGE")).toBe(false)
    })

    it("gives viewers no management or creation permissions", () => {
        expect(workspaceRoleHas(WorkspaceRole.VIEWER, "CONTENT_CREATE")).toBe(false)
        expect(workspaceRoleHas(WorkspaceRole.VIEWER, "CONTENT_MANAGE_ANY")).toBe(false)
    })

    it("grants nothing without a membership role", () => {
        expect(workspaceRoleHas(null, "CONTENT_CREATE")).toBe(false)
        expect(workspaceRoleHas(undefined, "WORKSPACE_DELETE")).toBe(false)
    })
})

describe("assignableWorkspaceRoles", () => {
    it("lets the owner hand out Viewer, Member and Admin, never Owner", () => {
        expect(assignableWorkspaceRoles(WorkspaceRole.OWNER)).toEqual([WorkspaceRole.VIEWER, WorkspaceRole.MEMBER, WorkspaceRole.ADMIN])
    })

    it("caps an admin at their own level", () => {
        expect(assignableWorkspaceRoles(WorkspaceRole.ADMIN)).toEqual([WorkspaceRole.VIEWER, WorkspaceRole.MEMBER, WorkspaceRole.ADMIN])
    })

    it("gives members, viewers and non-members nothing to assign", () => {
        expect(assignableWorkspaceRoles(WorkspaceRole.MEMBER)).toEqual([])
        expect(assignableWorkspaceRoles(WorkspaceRole.VIEWER)).toEqual([])
        expect(assignableWorkspaceRoles(null)).toEqual([])
    })
})

describe("canChangeWorkspaceRole", () => {
    it("lets an owner move an admin down to member", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER)).toBe(true)
    })

    it("lets an admin promote a member up to admin, the actor's own level", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.MEMBER, WorkspaceRole.ADMIN)).toBe(true)
    })

    it("stops an admin from changing another admin", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.ADMIN, WorkspaceRole.VIEWER)).toBe(false)
    })

    it("stops anyone from assigning Owner", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.OWNER, WorkspaceRole.MEMBER, WorkspaceRole.OWNER)).toBe(false)
        expect(canChangeWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.MEMBER, WorkspaceRole.OWNER)).toBe(false)
    })

    it("stops anyone from changing the Owner", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.OWNER, WorkspaceRole.OWNER, WorkspaceRole.ADMIN)).toBe(false)
    })

    it("stops members and viewers from changing roles", () => {
        expect(canChangeWorkspaceRole(WorkspaceRole.MEMBER, WorkspaceRole.VIEWER, WorkspaceRole.MEMBER)).toBe(false)
        expect(canChangeWorkspaceRole(WorkspaceRole.VIEWER, WorkspaceRole.VIEWER, WorkspaceRole.MEMBER)).toBe(false)
    })
})

describe("canRemoveWorkspaceMember", () => {
    it("lets an admin remove members but not admins", () => {
        expect(canRemoveWorkspaceMember(WorkspaceRole.ADMIN, WorkspaceRole.MEMBER)).toBe(true)
        expect(canRemoveWorkspaceMember(WorkspaceRole.ADMIN, WorkspaceRole.VIEWER)).toBe(true)
        expect(canRemoveWorkspaceMember(WorkspaceRole.ADMIN, WorkspaceRole.ADMIN)).toBe(false)
    })

    it("lets the owner remove admins but never another owner", () => {
        expect(canRemoveWorkspaceMember(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)).toBe(true)
        expect(canRemoveWorkspaceMember(WorkspaceRole.OWNER, WorkspaceRole.OWNER)).toBe(false)
    })

    it("stops members from removing anyone", () => {
        expect(canRemoveWorkspaceMember(WorkspaceRole.MEMBER, WorkspaceRole.VIEWER)).toBe(false)
    })
})

describe("isWorkspaceRole and formatWorkspaceRole", () => {
    it("accepts only the four workspace roles", () => {
        expect(isWorkspaceRole("ADMIN")).toBe(true)
        expect(isWorkspaceRole("SUPER_ADMIN")).toBe(false)
        expect(isWorkspaceRole("admin")).toBe(false)
    })

    it("formats roles for display", () => {
        expect(formatWorkspaceRole(WorkspaceRole.OWNER)).toBe("Owner")
        expect(formatWorkspaceRole(WorkspaceRole.VIEWER)).toBe("Viewer")
        expect(formatWorkspaceRole(null)).toBe("Viewer")
    })
})
