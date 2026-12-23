export const FolderMemberRole = {
    ADMIN: "ADMIN",
    MEMBER: "MEMBER",
} as const

export type FolderMemberRole = (typeof FolderMemberRole)[keyof typeof FolderMemberRole]

export function isFolderMemberRole(value: string): value is FolderMemberRole {
    return value === FolderMemberRole.ADMIN || value === FolderMemberRole.MEMBER
}

export function formatFolderMemberRole(role: FolderMemberRole): string {
    return role === FolderMemberRole.ADMIN ? "Admin" : "Member"
}
