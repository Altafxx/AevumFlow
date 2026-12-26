export const FolderMemberRole = {
    ADMIN: "ADMIN",
    MEMBER: "MEMBER",
} as const

export type FolderMemberRole = (typeof FolderMemberRole)[keyof typeof FolderMemberRole]

/** Type guard checking whether a string is a valid `FolderMemberRole` (`ADMIN` or `MEMBER`). */
export function isFolderMemberRole(value: string): value is FolderMemberRole {
    return value === FolderMemberRole.ADMIN || value === FolderMemberRole.MEMBER
}

/** Formats a folder member role for UI display (`"Admin"` or `"Member"`). */
export function formatFolderMemberRole(role: FolderMemberRole): string {
    return role === FolderMemberRole.ADMIN ? "Admin" : "Member"
}
