import { expect, signIn, test } from "./fixtures"
import { createFolder } from "./support/folders"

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
})
