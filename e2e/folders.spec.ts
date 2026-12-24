import { expect, signIn, test } from "./fixtures"
import { createFolder } from "./support/folders"

test.describe("folders", () => {
    test("a user creates a folder, finds it in the library, and deletes it", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "folders"))
        await createFolder(page, "E2E Reels", "Workspace wide")

        const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "E2E Reels", exact: true }) })
        await expect(row.getByText("Workspace wide")).toBeVisible()
        await expect(row.getByText("0 videos")).toBeVisible()

        await page.goto("/workspace/content")
        await expect(page.getByRole("button", { name: /E2E Reels/ })).toBeVisible()

        await page.goto("/folders")
        await page.getByRole("button", { name: "Delete E2E Reels" }).click()
        const confirm = page.getByRole("dialog", { name: "Delete this folder?" })
        await confirm.getByRole("button", { name: "Delete folder" }).click()
        await expect(confirm).toBeHidden()
        await expect(page.getByRole("link", { name: "E2E Reels", exact: true })).toHaveCount(0)
    })

    test("folder names are unique within a workspace", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "dupfolder"))
        await createFolder(page, "Dailies", "Private")

        await page.getByRole("button", { name: "New folder" }).click()
        const dialog = page.getByRole("dialog", { name: "New folder" })
        await dialog.getByLabel("Name").fill("Dailies")
        await dialog.getByRole("button", { name: "Create folder" }).click()
        await expect(page.getByText(/already/i)).toBeVisible()
        await page.keyboard.press("Escape")
        await expect(dialog).toBeHidden()
        await expect(page.getByRole("link", { name: "Dailies", exact: true })).toHaveCount(1)
    })
})
