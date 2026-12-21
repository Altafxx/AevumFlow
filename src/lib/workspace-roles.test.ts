import { describe, expect, it } from "vitest"
import {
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
            expect(workspaceRoleHas("OWNER", permission)).toBe(true)
        }
    })

    it("shows workspace statistics to owners and admins only", () => {
        expect(workspaceRoleHas("ADMIN", "STATISTICS_VIEW")).toBe(true)
        expect(workspaceRoleHas("MEMBER", "STATISTICS_VIEW")).toBe(false)
        expect(workspaceRoleHas("VIEWER", "STATISTICS_VIEW")).toBe(false)
    })

    it("lets admins manage content and people but not delete the workspace", () => {
        expect(workspaceRoleHas("ADMIN", "CONTENT_MANAGE_ANY")).toBe(true)
        expect(workspaceRoleHas("ADMIN", "INVITE_MANAGE")).toBe(true)
        expect(workspaceRoleHas("ADMIN", "WORKSPACE_RENAME")).toBe(true)
        expect(workspaceRoleHas("ADMIN", "WORKSPACE_DELETE")).toBe(false)
    })

    it("lets members create content but not manage other people's items", () => {
        expect(workspaceRoleHas("MEMBER", "CONTENT_CREATE")).toBe(true)
        expect(workspaceRoleHas("MEMBER", "CONTENT_MANAGE_ANY")).toBe(false)
        expect(workspaceRoleHas("MEMBER", "MEMBER_MANAGE")).toBe(false)
    })

    it("gives viewers no management or creation permissions", () => {
        expect(workspaceRoleHas("VIEWER", "CONTENT_CREATE")).toBe(false)
        expect(workspaceRoleHas("VIEWER", "CONTENT_MANAGE_ANY")).toBe(false)
    })

    it("grants nothing without a membership role", () => {
        expect(workspaceRoleHas(null, "CONTENT_CREATE")).toBe(false)
        expect(workspaceRoleHas(undefined, "WORKSPACE_DELETE")).toBe(false)
    })
})

describe("assignableWorkspaceRoles", () => {
    it("lets the owner hand out Viewer, Member and Admin, never Owner", () => {
        expect(assignableWorkspaceRoles("OWNER")).toEqual(["VIEWER", "MEMBER", "ADMIN"])
    })

    it("caps an admin at their own level", () => {
        expect(assignableWorkspaceRoles("ADMIN")).toEqual(["VIEWER", "MEMBER", "ADMIN"])
    })

    it("gives members, viewers and non-members nothing to assign", () => {
        expect(assignableWorkspaceRoles("MEMBER")).toEqual([])
        expect(assignableWorkspaceRoles("VIEWER")).toEqual([])
        expect(assignableWorkspaceRoles(null)).toEqual([])
    })
})

describe("canChangeWorkspaceRole", () => {
    it("lets an owner move an admin down to member", () => {
        expect(canChangeWorkspaceRole("OWNER", "ADMIN", "MEMBER")).toBe(true)
    })

    it("lets an admin promote a member up to admin, the actor's own level", () => {
        expect(canChangeWorkspaceRole("ADMIN", "MEMBER", "ADMIN")).toBe(true)
    })

    it("stops an admin from changing another admin", () => {
        expect(canChangeWorkspaceRole("ADMIN", "ADMIN", "VIEWER")).toBe(false)
    })

    it("stops anyone from assigning Owner", () => {
        expect(canChangeWorkspaceRole("OWNER", "MEMBER", "OWNER")).toBe(false)
        expect(canChangeWorkspaceRole("ADMIN", "MEMBER", "OWNER")).toBe(false)
    })

    it("stops anyone from changing the Owner", () => {
        expect(canChangeWorkspaceRole("OWNER", "OWNER", "ADMIN")).toBe(false)
    })

    it("stops members and viewers from changing roles", () => {
        expect(canChangeWorkspaceRole("MEMBER", "VIEWER", "MEMBER")).toBe(false)
        expect(canChangeWorkspaceRole("VIEWER", "VIEWER", "MEMBER")).toBe(false)
    })
})

describe("canRemoveWorkspaceMember", () => {
    it("lets an admin remove members but not admins", () => {
        expect(canRemoveWorkspaceMember("ADMIN", "MEMBER")).toBe(true)
        expect(canRemoveWorkspaceMember("ADMIN", "VIEWER")).toBe(true)
        expect(canRemoveWorkspaceMember("ADMIN", "ADMIN")).toBe(false)
    })

    it("lets the owner remove admins but never another owner", () => {
        expect(canRemoveWorkspaceMember("OWNER", "ADMIN")).toBe(true)
        expect(canRemoveWorkspaceMember("OWNER", "OWNER")).toBe(false)
    })

    it("stops members from removing anyone", () => {
        expect(canRemoveWorkspaceMember("MEMBER", "VIEWER")).toBe(false)
    })
})

describe("isWorkspaceRole and formatWorkspaceRole", () => {
    it("accepts only the four workspace roles", () => {
        expect(isWorkspaceRole("ADMIN")).toBe(true)
        expect(isWorkspaceRole("SUPER_ADMIN")).toBe(false)
        expect(isWorkspaceRole("admin")).toBe(false)
    })

    it("formats roles for display", () => {
        expect(formatWorkspaceRole("OWNER")).toBe("Owner")
        expect(formatWorkspaceRole("VIEWER")).toBe("Viewer")
        expect(formatWorkspaceRole(null)).toBe("Viewer")
    })
})
