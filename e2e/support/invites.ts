import { expect, type Page } from "@playwright/test"

/** Creates a reusable member invite link from `/workspace` as the signed-in Owner or Admin and returns its path. */
export async function createInviteLink(page: Page): Promise<string> {
    await page.goto("/workspace")
    await page.getByRole("button", { name: "Create invite" }).click()
    const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue()
    expect(link).toContain("/invite/")
    return new URL(link).pathname
}

/** Accepts the invite at `invitePath` as the signed-in user, which also makes that workspace current. */
export async function acceptInvite(page: Page, invitePath: string) {
    await page.goto(invitePath)
    await page.getByRole("button", { name: "Accept invite" }).click()
    await expect(page).toHaveURL(/\/folders/)
}
