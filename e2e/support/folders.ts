import { expect, type Page } from "@playwright/test"

export type FolderPrivacy = "Workspace wide" | "Private" | "Invitation"

/** Creates a folder from `/folders` with the chosen privacy and waits for it to appear in the list. */
export async function createFolder(page: Page, name: string, privacy: FolderPrivacy) {
    await page.goto("/folders")
    const firstFolder = page.getByRole("button", { name: /Create your first folder/ })
    const newFolder = page.getByRole("button", { name: "New folder" })
    await expect(firstFolder.or(newFolder)).toBeVisible()
    if (await firstFolder.isVisible()) await firstFolder.click()
    else await newFolder.click()

    const dialog = page.getByRole("dialog", { name: "New folder" })
    await dialog.getByLabel("Name").fill(name)
    // The radio input is visually hidden; its label is what people click.
    await dialog.getByText(privacy, { exact: true }).click()
    await expect(dialog.getByRole("radio", { name: new RegExp(`^${privacy}`) })).toBeChecked()
    await dialog.getByRole("button", { name: "Create folder" }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible()
}
