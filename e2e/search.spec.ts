import { randomBytes } from "node:crypto"
import { expect, signIn, test } from "./fixtures"
import { createProbeVideos } from "./support/probe-videos"

test.describe("video search", () => {
    test("explore and home narrow the list as you type, and Clear search restores it", async ({ page, probeUser }) => {
        const suffix = randomBytes(4).toString("hex")
        const user = probeUser("USER", "searcher")
        createProbeVideos(user, { prefix: `alpha${suffix}`, count: 3, visibility: "PUBLIC" })
        createProbeVideos(user, { prefix: `beta${suffix}`, count: 2, visibility: "PUBLIC" })
        await signIn(page, user)

        await page.goto("/explore")
        await page.waitForLoadState("networkidle")
        const box = page.getByRole("searchbox", { name: "Search videos" })
        await box.fill(`alpha${suffix}`)
        await expect(page).toHaveURL(new RegExp(`/explore\\?q=alpha${suffix}$`))
        await expect(page.getByText(`alpha${suffix}-02`, { exact: true })).toBeVisible()
        await expect(page.getByText(`beta${suffix}-01`, { exact: true })).toHaveCount(0)

        await box.fill(`nothing${suffix}`)
        await expect(page.getByText("No videos match your search")).toBeVisible()
        await page.getByRole("button", { name: "Clear search" }).click()
        await expect(page).toHaveURL(/\/explore$/)
        await expect(box).toHaveValue("")

        await page.goto(`/explore?q=alpha${suffix}`)
        await page.goBack()
        await expect(page).toHaveURL(/\/explore$/)
        await expect(box).toHaveValue("")

        await page.goto(`/home?q=beta${suffix}`)
        await expect(page.getByRole("heading", { name: `2 results for “beta${suffix}”` })).toBeVisible()
        await expect(page.getByText(`beta${suffix}-00`, { exact: true })).toBeVisible()
        await expect(page.getByText(`alpha${suffix}-00`, { exact: true })).toHaveCount(0)
        await expect(page.getByRole("searchbox", { name: "Search videos" })).toHaveValue(`beta${suffix}`)
    })

    test("the upload date range filters by the searcher's day, and workspace content searches too", async ({ page, probeUser }) => {
        const suffix = randomBytes(4).toString("hex")
        const user = probeUser("USER", "dater")
        createProbeVideos(user, { prefix: `delta${suffix}`, count: 2, visibility: "PUBLIC" })
        await signIn(page, user)

        const day = (offset: number) => {
            const date = new Date(Date.now() + offset * 86_400_000)
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
        }

        await page.goto(`/explore?q=delta${suffix}`)
        await expect(page.getByText(`delta${suffix}-01`, { exact: true })).toBeVisible()
        await page.waitForLoadState("networkidle")
        const dateMenu = page.getByRole("combobox", { name: "Upload date" })
        await dateMenu.click()
        await page.getByRole("option", { name: "Today" }).click()
        await expect(page).toHaveURL(new RegExp(`from=${day(0)}&tz=`))
        await expect(dateMenu).toHaveText("Today")
        await expect(page.getByText(`delta${suffix}-01`, { exact: true })).toBeVisible()

        await dateMenu.click()
        await page.getByRole("option", { name: "Custom range" }).click()
        await page.getByLabel("Uploaded from").fill(day(1))
        await expect(page).toHaveURL(/from=.*tz=/)
        await expect(page.getByText("No videos match your search")).toBeVisible()
        await page.getByLabel("Uploaded from").fill(day(0))
        await page.getByLabel("Uploaded to").fill(day(0))
        await expect(page.getByText(`delta${suffix}-01`, { exact: true })).toBeVisible()
        await expect(page.getByRole("searchbox", { name: "Search videos" })).toHaveValue(`delta${suffix}`)

        await page.goto("/workspace/content")
        await page.waitForLoadState("networkidle")
        await page.getByRole("searchbox", { name: "Search videos" }).fill(`delta${suffix}-00`)
        await expect(page).toHaveURL(/\/workspace\/content\?q=/)
        await expect(page.getByText(`delta${suffix}-00`, { exact: true })).toBeVisible()
        await expect(page.getByText(`delta${suffix}-01`, { exact: true })).toHaveCount(0)
    })

    test("the admin videos table also matches the uploader's email", async ({ page, probeUser }) => {
        const suffix = randomBytes(4).toString("hex")
        const admin = probeUser("ADMIN", "search-admin")
        createProbeVideos(admin, { prefix: `gamma${suffix}`, count: 2, visibility: "WORKSPACE" })
        await signIn(page, admin)

        await page.goto("/admin/videos")
        await page.waitForLoadState("networkidle")
        await page.getByRole("searchbox", { name: "Search videos" }).fill(admin.email)
        await expect(page).toHaveURL(/\/admin\/videos\?q=/)
        await expect(page.getByRole("link", { name: `gamma${suffix}-00` })).toBeVisible()
        await expect(page.getByRole("link", { name: `gamma${suffix}-01` })).toBeVisible()
        await expect(page.getByRole("button", { name: /Load more/ })).toHaveCount(0)
    })
})
