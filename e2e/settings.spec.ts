import { expect, expectSignedOut, signIn, test } from "./fixtures"

test.describe("account settings", () => {
    test("a private account hides its profile from other visitors, but not from its owner", async ({ browser, page, probeUser }) => {
        const owner = probeUser("USER", "private")
        const visitor = probeUser("USER", "visitor")

        await signIn(page, owner)
        await page.goto("/settings")
        const toggle = page.getByRole("switch", { name: "Private account" })
        await expect(toggle).not.toBeChecked()
        await toggle.click()
        await expect(page.getByText("Account set to private")).toBeVisible()
        await expect(toggle).toBeChecked()

        await page.goto(`/u/${owner.username}`)
        await expect(page.getByText("This account is private")).toHaveCount(0)

        const visitorContext = await browser.newContext()
        try {
            const visitorPage = await visitorContext.newPage()
            await signIn(visitorPage, visitor)
            await visitorPage.goto(`/u/${owner.username}`)
            await expect(visitorPage.getByText("This account is private")).toBeVisible()

            await page.goto("/settings")
            await page.getByRole("switch", { name: "Private account" }).click()
            await expect(page.getByText("Account set to public")).toBeVisible()

            await visitorPage.reload()
            await expect(visitorPage.getByText("This account is private")).toHaveCount(0)
            await expect(visitorPage.getByRole("heading", { level: 1, name: owner.name })).toBeVisible()
        } finally {
            await visitorContext.close()
        }
    })

    test("signing out other devices ends their sessions", async ({ browser, page, probeUser }) => {
        const user = probeUser("USER", "sessions")
        const otherContext = await browser.newContext()
        try {
            const otherPage = await otherContext.newPage()
            await signIn(otherPage, user)
            await signIn(page, user)

            await page.goto("/settings")
            await expect(page.getByText("Current", { exact: true })).toBeVisible()
            await page.getByRole("button", { name: "Sign out other devices (1)" }).click()
            await page.getByRole("dialog", { name: "Sign out other devices?" }).getByRole("button", { name: "Sign out other devices" }).click()
            await expect(page.getByText("Signed out 1 other device")).toBeVisible()
            await expect(page.getByRole("button", { name: /Sign out other devices \(/ })).toHaveCount(0)

            await expectSignedOut(otherPage)

            await page.goto("/home")
            await expect(page).toHaveURL(/\/home/)
        } finally {
            await otherContext.close()
        }
    })
})
