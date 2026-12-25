import { expect, signIn, test } from "./fixtures"

test.describe("personal API keys", () => {
    test("a user creates a non-expiring key, sees it once, and revokes it", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "apikeys"))
        await page.goto("/api-keys")
        await expect(page.getByText("No keys yet.")).toBeVisible()

        await page.getByLabel("Key name").fill("E2E living room")
        await page.getByRole("switch", { name: "Disable expiry" }).click()
        await expect(page.getByLabel("Expiry date")).toBeDisabled()
        await page.getByRole("button", { name: "Create key" }).click()

        await expect(page.getByText("Copy this key now. You won't see it again.")).toBeVisible()
        await expect(page.getByText("It doesn't expire.")).toBeVisible()
        await expect(page.getByRole("textbox", { name: "New API key" })).toHaveValue(/^af_/)
        await expect(page.getByText("1 of 10 active")).toBeVisible()

        const row = page.getByRole("listitem").filter({ hasText: "E2E living room" })
        await expect(row.getByText("Never used")).toBeVisible()

        await page.getByRole("button", { name: "Done" }).click()
        await expect(page.getByRole("textbox", { name: "New API key" })).toHaveCount(0)

        await page.reload()
        await expect(page.getByRole("textbox", { name: "New API key" })).toHaveCount(0)
        await page.getByRole("button", { name: "Revoke E2E living room" }).click()
        await page.getByRole("dialog", { name: "Revoke this API key?" }).getByRole("button", { name: "Revoke key" }).click()
        await expect(page.getByText("No keys yet.")).toBeVisible()
    })

    test("the create form starts with a 3-month expiry date", async ({ page, probeUser }) => {
        await signIn(page, probeUser("USER", "apiexpiry"))
        await page.goto("/api-keys")
        const expiry = page.getByLabel("Expiry date")
        // The default is filled in after hydration, so wait for it instead of reading the empty server HTML.
        await expect(expiry).toHaveValue(/^\d{4}-\d{2}-\d{2}$/)
        const value = await expiry.inputValue()
        const expected = new Date()
        expected.setMonth(expected.getMonth() + 3)
        const diffDays = Math.abs(new Date(`${value}T00:00:00`).getTime() - expected.getTime()) / 86_400_000
        expect(diffDays).toBeLessThan(2)
    })
})
