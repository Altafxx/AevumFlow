import { FolderVisibility as PrismaFolderVisibility } from "@/generated/prisma/enums"

export const FolderVisibility = PrismaFolderVisibility
export type FolderVisibility = (typeof FolderVisibility)[keyof typeof FolderVisibility]

export const FOLDER_VISIBILITIES = [
    FolderVisibility.WORKSPACE,
    FolderVisibility.PRIVATE,
    FolderVisibility.INVITATION,
] as const

export const DEFAULT_FOLDER_VISIBILITY: FolderVisibility = FolderVisibility.INVITATION

export const FOLDER_VISIBILITY_OPTIONS: { value: FolderVisibility; label: string; description: string }[] = [
    { value: FolderVisibility.WORKSPACE, label: "Workspace wide", description: "Everyone in this workspace can access this folder." },
    { value: FolderVisibility.PRIVATE, label: "Private", description: "Only you can access this folder." },
    { value: FolderVisibility.INVITATION, label: "Invitation", description: "Only you and invited members of this workspace." },
]

/** Type guard checking whether an unknown value is a valid `FolderVisibility` enum value. */
export function isFolderVisibility(value: unknown): value is FolderVisibility {
    return typeof value === "string" && (FOLDER_VISIBILITIES as readonly string[]).includes(value)
}

/** Returns the human-readable UI label for a folder privacy setting. */
export function formatFolderVisibility(value: FolderVisibility) {
    return FOLDER_VISIBILITY_OPTIONS.find((option) => option.value === value)?.label ?? value
}
