import { describe, expect, it } from "vitest"
import {
    PERMISSIONS,
    ROLES,
    canChangeUserRole,
    formatRole,
    hasOwnStatistics,
    isRole,
    isStaffRole,
    isSuperAdminRole,
    roleHasPermission,
    rolesUpTo,
} from "./permission-map"

describe("roleHasPermission", () => {
    it("gives staff and users every permission", () => {
        for (const role of ["SUPER_ADMIN", "ADMIN", "USER"] as const) {
            for (const permission of PERMISSIONS) expect(roleHasPermission(role, permission)).toBe(true)
        }
    })

    it("limits guests to reading", () => {
        expect(roleHasPermission("VIEWER", "VIDEO_READ")).toBe(true)
        expect(roleHasPermission("VIEWER", "FOLDER_READ")).toBe(true)
        expect(roleHasPermission("VIEWER", "VIDEO_CREATE")).toBe(false)
        expect(roleHasPermission("VIEWER", "FOLDER_DELETE")).toBe(false)
    })

    it("treats a missing role as a guest", () => {
        expect(roleHasPermission(null, "VIDEO_READ")).toBe(true)
        expect(roleHasPermission(undefined, "VIDEO_CREATE")).toBe(false)
    })
})

describe("role helpers", () => {
    it("recognizes only known roles", () => {
        for (const role of ROLES) expect(isRole(role)).toBe(true)
        expect(isRole("OWNER")).toBe(false)
        expect(isRole("super_admin")).toBe(false)
    })

    it("classifies staff, super admin and own statistics", () => {
        expect(isStaffRole("SUPER_ADMIN")).toBe(true)
        expect(isStaffRole("ADMIN")).toBe(true)
        expect(isStaffRole("USER")).toBe(false)
        expect(isSuperAdminRole("ADMIN")).toBe(false)
        expect(isSuperAdminRole("SUPER_ADMIN")).toBe(true)
        expect(hasOwnStatistics("USER")).toBe(true)
        expect(hasOwnStatistics("ADMIN")).toBe(true)
        expect(hasOwnStatistics("VIEWER")).toBe(false)
        expect(hasOwnStatistics(null)).toBe(false)
    })

    it("lists roles up to and including the ceiling, lowest first", () => {
        expect(rolesUpTo("VIEWER")).toEqual(["VIEWER"])
        expect(rolesUpTo("ADMIN")).toEqual(["VIEWER", "USER", "ADMIN"])
        expect(rolesUpTo("SUPER_ADMIN")).toEqual(["VIEWER", "USER", "ADMIN", "SUPER_ADMIN"])
    })

    it("formats roles for display", () => {
        expect(formatRole("SUPER_ADMIN")).toBe("Super admin")
        expect(formatRole("ADMIN")).toBe("Admin")
        expect(formatRole("USER")).toBe("User")
        expect(formatRole("VIEWER")).toBe("Viewer")
        expect(formatRole(null)).toBe("Guest")
    })
})

describe("canChangeUserRole", () => {
    it("blocks non-staff", () => {
        expect(canChangeUserRole("USER", "VIEWER", "USER")).toBe(false)
        expect(canChangeUserRole("VIEWER", "VIEWER", "VIEWER")).toBe(false)
    })

    it("blocks changing an equal or higher role", () => {
        expect(canChangeUserRole("ADMIN", "ADMIN", "USER")).toBe(false)
        expect(canChangeUserRole("ADMIN", "SUPER_ADMIN", "USER")).toBe(false)
        expect(canChangeUserRole("SUPER_ADMIN", "SUPER_ADMIN", "ADMIN")).toBe(false)
    })

    it("lets staff set a lower account up to their own role", () => {
        expect(canChangeUserRole("ADMIN", "USER", "ADMIN")).toBe(true)
        expect(canChangeUserRole("ADMIN", "USER", "SUPER_ADMIN")).toBe(false)
        expect(canChangeUserRole("SUPER_ADMIN", "ADMIN", "SUPER_ADMIN")).toBe(true)
        expect(canChangeUserRole("SUPER_ADMIN", "USER", "VIEWER")).toBe(true)
    })
})
