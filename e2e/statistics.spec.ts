import { expect, signIn, test } from "./fixtures"
import { createFolder } from "./support/folders"
import { acceptInvite, createInviteLink } from "./support/invites"

test.describe("statistics", () => {
    test("signed-out visitors are sent to sign in", async ({ page }) => {
        await page.goto("/statistics")
        await expect(page).toHaveURL(/\/login/)
    })

    test("a workspace owner switches between personal and workspace statistics", async ({ page, probeUser }) => {
        const owner = probeUser("USER", "statsowner")
        const workspaceName = `${owner.name}'s workspace`
        await signIn(page, owner)
        await createFolder(page, "E2E Stats Folder", "Workspace wide")

        await page.goto("/statistics")
        await expect(page.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible()
        const scopes = page.getByRole("navigation", { name: "Statistics" })
        await expect(scopes.getByRole("link", { name: "Personal" })).toHaveAttribute("aria-current", "page")
        await expect(scopes.getByRole("link", { name: "Admin" })).toHaveCount(0)
        await expect(page.getByRole("tab", { name: /API keys/ })).toBeVisible()
        await expect(page.getByRole("tab", { name: /Members/ })).toHaveCount(0)

        await scopes.getByRole("link", { name: "Workspace" }).click()
        await expect(page).toHaveURL(/\/statistics\/workspace$/)
        await expect(page.getByRole("heading", { level: 1, name: `Statistics for ${workspaceName}` })).toBeVisible()
        await expect(scopes.getByRole("link", { name: "Workspace" })).toHaveAttribute("aria-current", "page")
        await expect(page.getByRole("tab", { name: /Members/ })).toBeVisible()
        await expect(page.getByRole("tab", { name: /API keys/ })).toHaveCount(0)

        await page.getByRole("tab", { name: /Folders/ }).click()
        await expect(page.getByRole("tabpanel").getByText("E2E Stats Folder")).toBeVisible()
    })

    test("a plain member cannot open workspace statistics", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "statsboss")
        const member = probeUser("USER", "statsmember")
        await signIn(page, owner)
        const invitePath = await createInviteLink(page)

        const memberContext = await browser.newContext()
        try {
            const memberPage = await memberContext.newPage()
            await signIn(memberPage, member)
            await acceptInvite(memberPage, invitePath)

            await memberPage.goto("/statistics/workspace")
            await expect(memberPage).toHaveURL(/\/statistics$/)
            await expect(memberPage.getByRole("navigation", { name: "Statistics" })).toHaveCount(0)
        } finally {
            await memberContext.close()
        }
    })
})
