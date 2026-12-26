import { expect, test } from "./fixtures"

test("the cookie notice explains essential cookies and stays dismissed", async ({ page }) => {
    await page.goto("/login")
    await expect(page.getByRole("region", { name: "Cookie notice" })).toBeVisible()

    await page.goto("/explore")
    const notice = page.getByRole("region", { name: "Cookie notice" })
    await expect(notice).toBeVisible()
    await expect(notice.getByText("This site uses essential cookies")).toBeVisible()
    await notice.getByRole("link", { name: "See the cookie list" }).click()
    await expect(page).toHaveURL(/\/docs\/user/)
    await expect(page.getByRole("heading", { name: "Cookies" })).toBeVisible()

    await page.goto("/explore")
    await page.getByRole("region", { name: "Cookie notice" }).getByRole("button", { name: "Got it" }).click()
    await expect(page.getByRole("region", { name: "Cookie notice" })).toHaveCount(0)

    await page.reload()
    await expect(page.getByRole("region", { name: "Cookie notice" })).toHaveCount(0)
})
