import type { Locator, Page } from "@playwright/test"
import { expect, expectSignedOut, signIn, test } from "./fixtures"
import type { ProbeUser } from "./support/probe-users"

/** Shows 100 rows in the visible admin table so probe users are not hidden on a later page. */
async function showAllRows(page: Page) {
    const panel = page.getByRole("tabpanel")
    await panel.getByLabel("Rows per page").click()
    await page.getByRole("option", { name: "100" }).click()
}

/** Never lets e2e send a real email: switches the ban notice off when local SMTP would allow it. */
async function turnOffNotice(dialog: Locator, user: ProbeUser) {
    const notice = dialog.getByRole("switch", { name: `Email ${user.name} about this` })
    await expect(notice).toBeVisible()
    if (await notice.isChecked()) await notice.click()
    await expect(notice).not.toBeChecked()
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
            await turnOffNotice(dialog, target)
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
            const unbanDialog = page.getByRole("dialog", { name: "Unban user?" })
            await turnOffNotice(unbanDialog, target)
            await unbanDialog.getByRole("button", { name: "Unban user" }).click()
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

    test("staff can open admin statistics and switch scopes", async ({ page, probeUser }) => {
        await signIn(page, probeUser("ADMIN", "adminstats"))
        await page.goto("/admin/statistics")
        await expect(page.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible()
        const scopes = page.getByRole("navigation", { name: "Statistics" })
        await expect(scopes.getByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page")
        await expect(scopes.getByRole("link", { name: "Personal" })).toBeVisible()
        await expect(scopes.getByRole("link", { name: "Workspace" })).toBeVisible()
        await expect(page.getByRole("tab", { name: /Workspaces/ })).toBeVisible()
    })

    test("staff can change a lower-role user's role", async ({ page, probeUser }) => {
        const admin = probeUser("ADMIN", "roleadmin")
        const target = probeUser("USER", "roletarget")
        await signIn(page, admin)
        await page.goto("/admin/users")
        await showAllRows(page)

        const roleSelect = page.getByRole("combobox", { name: `Role for ${target.name}` })
        await roleSelect.click()
        await page.getByRole("option", { name: "Viewer", exact: true }).click()
        await expect(page.getByText(`${target.name} is now viewer`)).toBeVisible()
        await expect(roleSelect).toHaveText("Viewer")

        await roleSelect.click()
        await page.getByRole("option", { name: "User", exact: true }).click()
        await expect(page.getByText(`${target.name} is now user`)).toBeVisible()
    })

    test("staff can change roles for multiple lower-role users in bulk", async ({ page, probeUser }) => {
        const admin = probeUser("ADMIN", "bulkadmin")
        const userA = probeUser("USER", "bulka")
        const userB = probeUser("USER", "bulkb")
        await signIn(page, admin)
        await page.goto("/admin/users")
        await page.waitForLoadState("networkidle")
        await showAllRows(page)

        await page.getByRole("checkbox", { name: `Select ${userA.username}` }).check()
        await page.getByRole("checkbox", { name: `Select ${userB.username}` }).check()

        const bar = page.getByRole("region", { name: "Bulk actions" })
        await expect(bar).toContainText("2 selected")
        await bar.getByRole("combobox", { name: "New role" }).click()
        await page.getByRole("option", { name: "Viewer", exact: true }).click()
        await bar.getByRole("button", { name: "Change role" }).click()

        const dialog = page.getByRole("dialog", { name: "Change 2 accounts to Viewer?" })
        await dialog.getByRole("button", { name: "Change role" }).click()

        await expect(page.getByText("2 accounts set to Viewer")).toBeVisible()
        await expect(bar).toHaveCount(0)
        await expect(page.getByRole("combobox", { name: `Role for ${userA.name}` })).toHaveText("Viewer")
        await expect(page.getByRole("combobox", { name: `Role for ${userB.name}` })).toHaveText("Viewer")
    })
})
