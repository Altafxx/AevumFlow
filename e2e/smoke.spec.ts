import { expect, signIn, test } from "./fixtures"

test("signed-out visitors are sent to sign in from /home", async ({ page }) => {
    await page.goto("/home")
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
})

test("a new user signs in, lands on /home, and sees their workspace library", async ({ page, probeUser }) => {
    const user = probeUser("USER", "smoke")
    await signIn(page, user)
    await expect(page).toHaveURL(/\/home/)

    await page.goto("/workspace/content")
    await expect(page.getByRole("heading", { level: 1, name: `${user.name}'s workspace` })).toBeVisible()
    await expect(page.getByText("No videos yet")).toBeVisible()
})

test("a regular user cannot open the admin panel", async ({ page, probeUser }) => {
    await signIn(page, probeUser("USER", "noadmin"))
    await page.goto("/admin")
    await expect(page).not.toHaveURL(/\/admin/)
})

test("documentation is reachable for visitors", async ({ page }) => {
    const response = await page.goto("/docs")
    expect(response?.ok()).toBe(true)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
})
