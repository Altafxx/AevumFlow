import type { AccountSettingsView } from "@/lib/account-settings"

export type AccountActionResult = { error: string; settings?: AccountSettingsView } | { ok: true; settings: AccountSettingsView }

export type ApplyAccountAction = (key: string, action: () => Promise<AccountActionResult>, success: string) => Promise<void>
