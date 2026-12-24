import { expect, signIn, test } from "./fixtures"

test("/register renders for guests and redirects signed-in users to /home", async ({ page, probeUser }) => {
    await page.goto("/register")
    await expect(page.getByRole("button", { name: /create account|sign up/i })).toBeVisible()

    await signIn(page, probeUser("USER", "reg"))
    await page.goto("/register")
    await expect(page).toHaveURL(/\/home/)
})

test("/setup redirects away when the site is already initialized", async ({ page }) => {
    await page.goto("/setup")
    await expect(page).not.toHaveURL(/\/setup/)
})

test("staff can open /admin/trash, /admin/settings, and /admin/queue while regular users are blocked", async ({ page, probeUser }) => {
    await signIn(page, probeUser("USER", "nonstaff"))
    for (const path of ["/admin/trash", "/admin/settings", "/admin/queue"]) {
        await page.goto(path)
        await expect(page).not.toHaveURL(new RegExp(`${path}$`))
    }
})

test("admin can open /admin/trash, /admin/settings, and /admin/queue", async ({ page, probeUser }) => {
    await signIn(page, probeUser("ADMIN", "staff"))
    for (const path of ["/admin/trash", "/admin/settings", "/admin/queue"]) {
        await page.goto(path)
        await expect(page).toHaveURL(new RegExp(`${path}$`))
    }
})
