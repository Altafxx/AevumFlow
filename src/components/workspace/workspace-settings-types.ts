import type { fetchWorkspaceSettings } from "@/app/action/workspace-settings"

export type WorkspaceSettings = NonNullable<Awaited<ReturnType<typeof fetchWorkspaceSettings>>>
