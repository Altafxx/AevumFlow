import { expect, signIn, test } from "./fixtures"
import { createFolder } from "./support/folders"
import { acceptInvite, createInviteLink } from "./support/invites"

test.describe("workspace invites and folder access", () => {
    test("an invited member joins through a link and only sees folders they can access", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "owner")
        const member = probeUser("USER", "member")
        const latecomer = probeUser("USER", "late")
        const workspaceName = `${owner.name}'s workspace`

        await signIn(page, owner)
        await createFolder(page, "Team Shared", "Workspace wide")
        await createFolder(page, "Owner Only", "Private")

        await page.goto("/workspace")
        await page.getByRole("button", { name: "Create invite" }).click()
        const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue()
        expect(link).toContain("/invite/")
        const invitePath = new URL(link).pathname

        const memberContext = await browser.newContext()
        try {
            const memberPage = await memberContext.newPage()
            await signIn(memberPage, member)
            await memberPage.goto(invitePath)
            await expect(memberPage.getByText(`Join ${workspaceName}`)).toBeVisible()
            await expect(memberPage.getByText("You're invited as member.")).toBeVisible()
            await memberPage.getByRole("button", { name: "Accept invite" }).click()
            await expect(memberPage).toHaveURL(/\/folders/)

            await expect(memberPage.getByRole("link", { name: "Team Shared", exact: true })).toBeVisible()
            await expect(memberPage.getByText("Owner Only")).toHaveCount(0)

            await memberPage.goto("/workspace/content")
            await expect(memberPage.getByRole("heading", { level: 1, name: workspaceName })).toBeVisible()
            await expect(memberPage.getByRole("button", { name: /Team Shared/ })).toBeVisible()
            await expect(memberPage.getByText("Owner Only")).toHaveCount(0)
        } finally {
            await memberContext.close()
        }

        await page.goto("/workspace")
        await expect(page.getByText(member.name)).toBeVisible()
        await page.getByRole("button", { name: "Revoke invite for shareable link" }).click()
        const revokeDialog = page.getByRole("dialog", { name: "Revoke this invite?" })
        await revokeDialog.getByRole("button", { name: "Revoke invite" }).click()
        await expect(revokeDialog).toBeHidden()
        await expect(page.getByRole("button", { name: "Revoke invite for shareable link" })).toHaveCount(0)

        const lateContext = await browser.newContext()
        try {
            const latePage = await lateContext.newPage()
            await signIn(latePage, latecomer)
            await latePage.goto(invitePath)
            await expect(latePage.getByText("This invite is not valid")).toBeVisible()
        } finally {
            await lateContext.close()
        }
    })

    test("the workspace owner sees other people's private folders as locked", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "lockowner")
        const member = probeUser("USER", "lockmember")

        await signIn(page, owner)
        await page.goto("/workspace")
        await page.getByRole("button", { name: "Create invite" }).click()
        const invitePath = new URL(await page.getByRole("textbox", { name: "Invite link" }).inputValue()).pathname

        const memberContext = await browser.newContext()
        try {
            const memberPage = await memberContext.newPage()
            await signIn(memberPage, member)
            await memberPage.goto(invitePath)
            await memberPage.getByRole("button", { name: "Accept invite" }).click()
            await expect(memberPage).toHaveURL(/\/folders/)
            await createFolder(memberPage, "Member Private", "Private")
        } finally {
            await memberContext.close()
        }

        await page.goto("/folders")
        const row = page.getByRole("listitem").filter({ hasText: "Member Private" })
        await expect(row.getByText("You're not in this folder")).toBeVisible()
        await expect(page.getByRole("link", { name: "Member Private" })).toHaveCount(0)
    })

    test("owner changes a member to Viewer (blocking upload) and removes them", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "roleowner")
        const member = probeUser("USER", "rolemember")

        await signIn(page, owner)
        const invitePath = await createInviteLink(page)

        const memberContext = await browser.newContext()
        try {
            const memberPage = await memberContext.newPage()
            await signIn(memberPage, member)
            await acceptInvite(memberPage, invitePath)

            await page.goto("/workspace")
            await page.getByRole("combobox", { name: `Role for ${member.name}` }).click()
            await page.getByRole("option", { name: "Viewer", exact: true }).click()
            await expect(page.getByRole("combobox", { name: `Role for ${member.name}` })).toHaveText("Viewer")

            await memberPage.goto("/upload")
            await expect(memberPage.getByRole("heading", { level: 1, name: "You can't upload here" })).toBeVisible()

            await page.getByRole("button", { name: `Remove ${member.name}` }).click()
            const removeDialog = page.getByRole("dialog", { name: "Remove this member?" })
            await removeDialog.getByRole("button", { name: "Remove member" }).click()
            await expect(removeDialog).toBeHidden()
            await expect(page.getByRole("combobox", { name: `Role for ${member.name}` })).toHaveCount(0)
        } finally {
            await memberContext.close()
        }
    })

    test("owner creates and revokes a workspace API key", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "wsapikey"))
        await page.goto("/workspace")

        await page.getByLabel("Key name").fill("E2E embed player")
        await page.getByLabel("Allowed origin (optional)").fill("https://player.example.com")
        await page.getByRole("switch", { name: "Disable expiry" }).click()
        await page.getByRole("button", { name: "Create workspace key" }).click()

        await expect(page.getByText("Workspace API key created")).toBeVisible()
        await expect(page.getByRole("textbox", { name: "New workspace API key" })).toHaveValue(/^af_/)
        await expect(page.getByText("https://player.example.com")).toBeVisible()

        await page.reload()
        await expect(page.getByRole("textbox", { name: "New workspace API key" })).toHaveCount(0)

        await page.getByRole("button", { name: "Revoke E2E embed player" }).click()
        const revokeDialog = page.getByRole("dialog", { name: "Revoke this workspace API key?" })
        await revokeDialog.getByRole("button", { name: "Revoke key" }).click()
        await expect(revokeDialog).toBeHidden()
        await expect(page.getByText("Workspace API key revoked")).toBeVisible()
        await expect(page.getByRole("button", { name: "Revoke E2E embed player" })).toHaveCount(0)
    })

    test("owner renames a workspace and deletes it by confirming its name", async ({ page, probeUser }) => {
        const owner = probeUser("USER", "wsrename")
        await signIn(page, owner)
        await page.goto("/workspace")

        await page.getByLabel("Workspace name").fill("Studio Renamed")
        await page.getByRole("button", { name: "Save", exact: true }).click()
        await expect(page.getByRole("button", { name: "Workspace: Studio Renamed" })).toBeVisible()

        await page.getByRole("button", { name: "Delete workspace" }).click()
        const deleteDialog = page.getByRole("dialog", { name: "Delete Studio Renamed?" })
        const confirmBtn = deleteDialog.getByRole("button", { name: "Delete workspace" })
        await expect(confirmBtn).toBeDisabled()
        await deleteDialog.getByLabel("Workspace name to confirm").fill("Studio Renamed")
        await expect(confirmBtn).toBeEnabled()
        await confirmBtn.click()
        await expect(deleteDialog).toBeHidden()
        await expect(page.getByRole("heading", { level: 1, name: `${owner.name}'s workspace` })).toBeVisible()
    })
})
