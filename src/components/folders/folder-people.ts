import type { fetchFolderMembers, fetchFoldersWithStats } from "@/app/action/folder"

export type FolderRow = Awaited<ReturnType<typeof fetchFoldersWithStats>>["folders"][number]
export type MemberList = Exclude<Awaited<ReturnType<typeof fetchFolderMembers>>, { error: string }>
export type FolderMember = MemberList["members"][number]
export type FolderCandidate = MemberList["candidates"][number]

/** Display label for a folder member or candidate: name with @username, or falls back to email then id. */
export function personLabel(person: { name: string | null; username?: string | null; email: string | null; id: string }) {
    if (person.username) {
        return person.name ? `${person.name} (@${person.username})` : `@${person.username}`
    }
    return person.name || person.email || person.id
}
