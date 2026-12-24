import type { Page } from "@playwright/test"
import { expect, expectSignedOut, signIn, test } from "./fixtures"
import type { ProbeUser } from "./support/probe-users"

/** Shows 100 rows in the visible admin table so probe users are not hidden on a later page. */
async function showAllRows(page: Page) {
    const panel = page.getByRole("tabpanel")
    await panel.getByLabel("Rows per page").click()
    await page.getByRole("option", { name: "100" }).click()
}

async function expectBannedAtLogin(page: Page, user: ProbeUser) {
    await page.goto("/login")
    await page.getByLabel("Email or username").fill(user.username)
    await page.getByLabel("Password").fill(user.password)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page.getByText("This account has been banned")).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
}

test.describe("admin panel", () => {
    test("every admin tab has its own deep link", async ({ page, probeUser }) => {
        await signIn(page, probeUser("ADMIN", "tabs"))
        for (const tab of ["Videos", "Folders", "Users", "Banned", "Queue", "Trash", "Settings"]) {
            await page.goto(`/admin/${tab.toLowerCase()}`)
            await expect(page.getByRole("tab", { name: new RegExp(`^${tab}`) })).toHaveAttribute("aria-selected", "true")
        }
    })

    test("staff ban a user for 24 hours, the user cannot sign in, and unbanning restores access", async ({ browser, page, probeUser }) => {
        const admin = probeUser("ADMIN", "banner")
        const target = probeUser("USER", "banned")

        const targetContext = await browser.newContext()
        try {
            const targetPage = await targetContext.newPage()
            await signIn(targetPage, target)

            await signIn(page, admin)
            await page.goto("/admin/users")
            await showAllRows(page)
            await page.getByRole("button", { name: `Ban ${target.name}` }).click()
            const dialog = page.getByRole("dialog", { name: "Ban user?" })
            await dialog.getByLabel("Duration").click()
            await page.getByRole("option", { name: "24 hours" }).click()
            await dialog.getByLabel("Reason (optional)").fill("E2E check")
            await dialog.getByRole("button", { name: "Ban user" }).click()
            await expect(page.getByText(`${target.name} has been banned`)).toBeVisible()

            // Banning revokes active sessions immediately.
            await expectSignedOut(targetPage)
            await expectBannedAtLogin(targetPage, target)

            await page.goto("/admin/banned")
            const row = page.getByRole("row").filter({ hasText: target.name })
            await expect(row).toBeVisible()
            await expect(row.getByText("E2E check")).toBeVisible()
            await row.getByRole("button", { name: `Unban ${target.name}` }).click()
            await page.getByRole("dialog", { name: "Unban user?" }).getByRole("button", { name: "Unban user" }).click()
            await expect(page.getByText(`${target.name} has been unbanned`)).toBeVisible()

            await signIn(targetPage, target)
            await expect(targetPage).toHaveURL(/\/home/)
        } finally {
            await targetContext.close()
        }
    })

    test("staff cannot ban someone with an equal role", async ({ page, probeUser }) => {
        const admin = probeUser("ADMIN", "peer1")
        const peer = probeUser("ADMIN", "peer2")
        await signIn(page, admin)
        await page.goto("/admin/users")
        await showAllRows(page)
        await expect(page.getByRole("row").filter({ hasText: peer.name })).toBeVisible()
        await expect(page.getByRole("button", { name: `Ban ${peer.name}` })).toHaveCount(0)
    })
})
