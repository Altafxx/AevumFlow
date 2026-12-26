import { expect, signIn, test } from "./fixtures"
import { createProbeVideos } from "./support/probe-videos"

test.describe("paged lists", () => {
    test("home and explore show 24 videos a page, with Next and Previous links", async ({ page, probeUser }) => {
        const user = probeUser("USER", "pager")
        createProbeVideos(user, { prefix: "pager", count: 52, visibility: "PUBLIC" })
        await signIn(page, user)

        await page.goto("/home")
        await expect(page.getByText("pager-51", { exact: true })).toBeVisible()
        await expect(page.getByText("pager-27", { exact: true })).toHaveCount(0)
        await page.getByRole("navigation", { name: "Pagination" }).getByRole("link", { name: "Next" }).click()
        await expect(page).toHaveURL(/\/home\?page=2$/)
        await expect(page.getByText("pager-27", { exact: true })).toBeVisible()
        await expect(page.getByText("pager-51", { exact: true })).toHaveCount(0)
        await page.getByRole("navigation", { name: "Pagination" }).getByRole("link", { name: "Previous" }).click()
        await expect(page.getByText("pager-51", { exact: true })).toBeVisible()

        await page.goto("/explore")
        await expect(page.getByText("pager-51", { exact: true })).toBeVisible()
        await page.goto("/explore?page=3")
        await expect(page.getByText("pager-00", { exact: true })).toBeVisible()
        await expect(page.getByRole("navigation", { name: "Pagination" }).getByRole("link", { name: "Next" })).toHaveCount(0)
    })

    test("the admin videos table loads the next page on Load more", async ({ page, probeUser }) => {
        const admin = probeUser("ADMIN", "pager-admin")
        createProbeVideos(admin, { prefix: "admin-pager", count: 52, visibility: "WORKSPACE" })
        await signIn(page, admin)

        await page.goto("/admin/videos")
        const loadMore = page.getByRole("button", { name: /Load more/ })
        await expect(loadMore).toBeVisible()
        await expect(loadMore).toHaveText(/\(50 of \d+\)/)
        await loadMore.click()
        await expect(async () => {
            const remaining = await page.getByRole("button", { name: /Load more/ }).count()
            if (remaining === 0) return
            await expect(page.getByRole("button", { name: /Load more/ })).toHaveText(/\(100 of \d+\)/)
        }).toPass()
    })
})
