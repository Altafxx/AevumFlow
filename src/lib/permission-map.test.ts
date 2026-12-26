import { describe, expect, it } from "vitest"
import {
    PERMISSIONS,
    Role,
    ROLES,
    canBanUser,
    canChangeUserRole,
    formatRole,
    hasOwnStatistics,
    isRole,
    isStaffRole,
    isSuperAdminRole,
    roleHasPermission,
    rolesUpTo,
} from "./permission-map"
import { Permission } from "@/lib/permission-map"

describe("roleHasPermission", () => {
    it("gives staff and users every permission", () => {
        for (const role of [Role.SUPER_ADMIN, Role.ADMIN, Role.USER] as const) {
            for (const permission of PERMISSIONS) expect(roleHasPermission(role, permission)).toBe(true)
        }
    })

    it("limits guests to reading", () => {
        expect(roleHasPermission(Role.VIEWER, Permission.VIDEO_READ)).toBe(true)
        expect(roleHasPermission(Role.VIEWER, Permission.FOLDER_READ)).toBe(true)
        expect(roleHasPermission(Role.VIEWER, Permission.VIDEO_CREATE)).toBe(false)
        expect(roleHasPermission(Role.VIEWER, Permission.FOLDER_DELETE)).toBe(false)
    })

    it("treats a missing role as a guest", () => {
        expect(roleHasPermission(null, Permission.VIDEO_READ)).toBe(true)
        expect(roleHasPermission(undefined, Permission.VIDEO_CREATE)).toBe(false)
    })
})

describe("role helpers", () => {
    it("recognizes only known roles", () => {
        for (const role of ROLES) expect(isRole(role)).toBe(true)
        expect(isRole("OWNER")).toBe(false)
        expect(isRole("super_admin")).toBe(false)
    })

    it("classifies staff, super admin and own statistics", () => {
        expect(isStaffRole(Role.SUPER_ADMIN)).toBe(true)
        expect(isStaffRole(Role.ADMIN)).toBe(true)
        expect(isStaffRole(Role.USER)).toBe(false)
        expect(isSuperAdminRole(Role.ADMIN)).toBe(false)
        expect(isSuperAdminRole(Role.SUPER_ADMIN)).toBe(true)
        expect(hasOwnStatistics(Role.USER)).toBe(true)
        expect(hasOwnStatistics(Role.ADMIN)).toBe(true)
        expect(hasOwnStatistics(Role.VIEWER)).toBe(false)
        expect(hasOwnStatistics(null)).toBe(false)
    })

    it("lists roles up to and including the ceiling, lowest first", () => {
        expect(rolesUpTo(Role.VIEWER)).toEqual([Role.VIEWER])
        expect(rolesUpTo(Role.ADMIN)).toEqual([Role.VIEWER, Role.USER, Role.ADMIN])
        expect(rolesUpTo(Role.SUPER_ADMIN)).toEqual([Role.VIEWER, Role.USER, Role.ADMIN, Role.SUPER_ADMIN])
    })

    it("formats roles for display", () => {
        expect(formatRole(Role.SUPER_ADMIN)).toBe("Super admin")
        expect(formatRole(Role.ADMIN)).toBe("Admin")
        expect(formatRole(Role.USER)).toBe("User")
        expect(formatRole(Role.VIEWER)).toBe("Viewer")
        expect(formatRole(null)).toBe("Guest")
    })
})

describe("canChangeUserRole", () => {
    it("blocks non-staff", () => {
        expect(canChangeUserRole(Role.USER, Role.VIEWER, Role.USER)).toBe(false)
        expect(canChangeUserRole(Role.VIEWER, Role.VIEWER, Role.VIEWER)).toBe(false)
    })

    it("blocks changing an equal or higher role", () => {
        expect(canChangeUserRole(Role.ADMIN, Role.ADMIN, Role.USER)).toBe(false)
        expect(canChangeUserRole(Role.ADMIN, Role.SUPER_ADMIN, Role.USER)).toBe(false)
        expect(canChangeUserRole(Role.SUPER_ADMIN, Role.SUPER_ADMIN, Role.ADMIN)).toBe(false)
    })

    it("lets staff set a lower account up to their own role", () => {
        expect(canChangeUserRole(Role.ADMIN, Role.USER, Role.ADMIN)).toBe(true)
        expect(canChangeUserRole(Role.ADMIN, Role.USER, Role.SUPER_ADMIN)).toBe(false)
        expect(canChangeUserRole(Role.SUPER_ADMIN, Role.ADMIN, Role.SUPER_ADMIN)).toBe(true)
        expect(canChangeUserRole(Role.SUPER_ADMIN, Role.USER, Role.VIEWER)).toBe(true)
    })
})

describe("canBanUser", () => {
    it("blocks non-staff and equal or higher roles", () => {
        expect(canBanUser(Role.USER, Role.VIEWER)).toBe(false)
        expect(canBanUser(Role.VIEWER, Role.VIEWER)).toBe(false)
        expect(canBanUser(Role.ADMIN, Role.ADMIN)).toBe(false)
        expect(canBanUser(Role.ADMIN, Role.SUPER_ADMIN)).toBe(false)
        expect(canBanUser(Role.SUPER_ADMIN, Role.SUPER_ADMIN)).toBe(false)
    })

    it("lets staff ban accounts strictly below their own role", () => {
        expect(canBanUser(Role.ADMIN, Role.USER)).toBe(true)
        expect(canBanUser(Role.ADMIN, Role.VIEWER)).toBe(true)
        expect(canBanUser(Role.SUPER_ADMIN, Role.ADMIN)).toBe(true)
        expect(canBanUser(Role.SUPER_ADMIN, Role.USER)).toBe(true)
        expect(canBanUser(Role.SUPER_ADMIN, Role.VIEWER)).toBe(true)
    })
})
