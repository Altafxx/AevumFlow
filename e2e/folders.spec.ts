import { expect, signIn, test } from "./fixtures"
import { createFolder } from "./support/folders"
import { acceptInvite, createInviteLink } from "./support/invites"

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

    test("invitation folder grants access to invited members, supports admin role, and revokes on removal", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "foldowner")
        const member = probeUser("USER", "foldmember")

        await signIn(page, owner)
        await createFolder(page, "Client Review", "Invitation")
        const invitePath = await createInviteLink(page)

        const memberContext = await browser.newContext()
        try {
            const memberPage = await memberContext.newPage()
            await signIn(memberPage, member)
            await acceptInvite(memberPage, invitePath)
            await expect(memberPage.getByRole("link", { name: "Client Review", exact: true })).toHaveCount(0)

            await page.goto("/folders")
            await page.getByRole("button", { name: "Access to Client Review" }).click()
            const accessDialog = page.getByRole("dialog", { name: "Who can access Client Review" })
            await accessDialog.getByLabel("Username to invite").fill(`@${member.username}`)
            await accessDialog.getByLabel("Username to invite").press("Enter")
            await expect(page.getByText("Member invited")).toBeVisible()

            await accessDialog.getByRole("combobox", { name: `Role for ${member.name}` }).click()
            await page.getByRole("option", { name: "Admin", exact: true }).click()
            await expect(page.getByText("Role set to Admin")).toBeVisible()

            await memberPage.goto("/folders")
            await memberPage.getByRole("link", { name: "Client Review", exact: true }).click()
            await expect(memberPage.getByRole("heading", { level: 1, name: "Client Review" })).toBeVisible()
            const folderPath = new URL(memberPage.url()).pathname

            await accessDialog.getByRole("button", { name: `Remove ${member.name}` }).click()
            const removeDialog = page.getByRole("dialog", { name: "Remove this member?" })
            await removeDialog.getByRole("button", { name: "Remove member" }).click()
            await expect(removeDialog).toBeHidden()
            await expect(page.getByText("Member removed")).toBeVisible()

            expect((await memberPage.goto(folderPath))?.status()).toBe(404)
        } finally {
            await memberContext.close()
        }
    })
})
