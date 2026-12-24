import { expect, signIn, test } from "./fixtures"

test.describe("signing in and out", () => {
    test("a wrong password keeps the user on /login with an error", async ({ page, probeUser }) => {
        const user = probeUser("USER", "badpass")
        await page.goto("/login")
        await page.getByLabel("Email or username").fill(user.username)
        await page.getByLabel("Password").fill(`${user.password}-wrong`)
        await page.getByRole("button", { name: "Sign in" }).click()
        await expect(page.getByText("Invalid credentials")).toBeVisible()
        await expect(page).toHaveURL(/\/login/)
    })

    test("signing in with an email works too, and returns to the page that asked", async ({ page, probeUser }) => {
        const user = probeUser("USER", "byemail")
        await page.goto("/workspace/content")
        await expect(page).toHaveURL(/\/login\?from=/)
        await page.getByLabel("Email or username").fill(user.email)
        await page.getByLabel("Password").fill(user.password)
        await page.getByRole("button", { name: "Sign in" }).click()
        await expect(page).toHaveURL(/\/workspace\/content/)
    })

    test("signed-in users are sent from the auth pages to /home", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "authpages"))
        for (const path of ["/login", "/register", "/forgot-password"]) {
            await page.goto(path)
            await expect(page).toHaveURL(/\/home/)
        }
    })

    test("signing out ends the session", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "signout"))
        await page.getByRole("button", { name: "Account menu" }).click()
        await page.getByRole("menu", { name: "Account" }).getByRole("menuitem", { name: "Sign out" }).click()
        await expect(page).toHaveURL(/\/login/)
        await page.goto("/home")
        await expect(page).toHaveURL(/\/login/)
    })

    test("the landing page and explore stay open to signed-out visitors", async ({ page }) => {
        await page.goto("/")
        await expect(page).toHaveURL(/\/$/)
        await page.goto("/explore")
        await expect(page).toHaveURL(/\/explore/)
    })
})
