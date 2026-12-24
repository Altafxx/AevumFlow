import { expect, signIn, test } from "./fixtures"

test.describe("profile menu", () => {
    test("a regular user sees personal and workspace sections, but no admin section", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "menu"))
        await page.getByRole("button", { name: "Account menu" }).click()
        const menu = page.getByRole("menu", { name: "Account" })

        for (const name of ["Account settings", "API keys", "Your statistics", "Videos & folders", "Folders", "Trash"]) {
            await expect(menu.getByRole("menuitem", { name, exact: true })).toBeVisible()
        }
        await expect(menu.getByRole("menuitem", { name: "Admin panel" })).toHaveCount(0)

        await menu.getByRole("menuitem", { name: "Videos & folders" }).click()
        await expect(page).toHaveURL(/\/workspace\/content/)
    })

    test("staff also get the admin section", async ({ page, probeUser }) => {
        await signIn(page, probeUser("ADMIN", "staffmenu"))
        await page.getByRole("button", { name: "Account menu" }).click()
        const menu = page.getByRole("menu", { name: "Account" })
        await menu.getByRole("menuitem", { name: "Admin panel" }).click()
        await expect(page).toHaveURL(/\/admin/)
    })
})
