import { randomBytes } from "node:crypto"
import { expect, signIn, test } from "./fixtures"
import { sampleVideoPath } from "./support/sample-video"

test.describe("video lifecycle", () => {
    test("upload, encode, share publicly, filter by tag, trash, and delete forever", async ({ browser, page, probeUser }) => {
        test.setTimeout(300_000)
        const owner = probeUser("USER", "uploader")
        const suffix = randomBytes(3).toString("hex")
        const title = `E2E clip ${suffix}`
        const tag = `e2e${suffix}`
        const samplePath = sampleVideoPath()

        await signIn(page, owner)
        await page.goto("/upload")
        await expect(page.getByRole("heading", { level: 1, name: "Upload video" })).toBeVisible()
        const chooser = page.waitForEvent("filechooser")
        await page.getByRole("button", { name: /Drop a video here/ }).click()
        await (await chooser).setFiles(samplePath)
        await expect(page.getByText("e2e-sample.mp4")).toBeVisible()
        await page.getByLabel("Title").fill(title)
        await page.getByLabel("Tags").fill(`#${tag}`)
        await expect(page.getByRole("radiogroup", { name: "Who can watch" }).getByRole("radio", { name: /^Workspace/ })).toBeChecked()
        await page.getByRole("button", { name: "Upload", exact: true }).click()
        await expect(page.getByText("Uploaded. Encoding starts now.")).toBeVisible({ timeout: 60_000 })

        await page.goto("/workspace/content")
        const row = page.getByRole("listitem").filter({ hasText: title })
        await expect(row.getByRole("button", { name: `Show only videos tagged ${tag}` })).toBeVisible()
        await expect(async () => {
            await page.reload()
            await expect(row.getByText("Ready", { exact: true })).toBeVisible({ timeout: 2_000 })
        }).toPass({ timeout: 180_000, intervals: [3_000] })

        await row.getByRole("link", { name: title }).click()
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
        const videoPath = new URL(page.url()).pathname

        const visitorContext = await browser.newContext()
        try {
            const visitor = await visitorContext.newPage()
            expect((await visitor.goto(videoPath))?.status()).toBe(404)
            await visitor.goto(`/explore?tag=${tag}`)
            await expect(visitor.getByText(`No public videos tagged #${tag}`)).toBeVisible()

            const scope = page.getByRole("radiogroup", { name: "Who can watch" })
            await scope.getByText("Public", { exact: true }).click()
            await expect(scope.getByRole("radio", { name: /^Public/ })).toBeChecked()
            await page.getByRole("button", { name: "Save changes" }).click()
            await expect(page.getByText("Now visible to: Public")).toBeVisible()

            await visitor.goto(videoPath)
            await expect(visitor.getByRole("heading", { level: 1, name: title })).toBeVisible()
            await visitor.getByRole("list", { name: "Video tags" }).getByRole("link", { name: `#${tag}` }).click()
            await expect(visitor).toHaveURL(new RegExp(`/explore\\?tag=${tag}$`))
            const card = visitor.getByRole("region", { name: "Public videos" }).getByRole("link", { name: new RegExp(title) })
            await expect(card).toBeVisible()
            await expect(card).toContainText(`${owner.name}'s workspace`)

            await page.getByRole("button", { name: "Delete video" }).click()
            const trashDialog = page.getByRole("dialog", { name: "Move to trash?" })
            await trashDialog.getByRole("button", { name: "Delete video" }).click()
            await expect(trashDialog).toBeHidden()

            expect((await visitor.goto(videoPath))?.status()).toBe(404)
            await visitor.goto(`/explore?tag=${tag}`)
            await expect(visitor.getByText(`No public videos tagged #${tag}`)).toBeVisible()
        } finally {
            await visitorContext.close()
        }

        await page.goto("/trash")
        await page.getByRole("button", { name: `Delete ${title} forever` }).click()
        const forever = page.getByRole("dialog", { name: "Delete forever?" })
        await forever.getByRole("button", { name: "Delete forever" }).click()
        await expect(page.getByText("Video permanently deleted")).toBeVisible()
        await expect(page.getByRole("button", { name: `Delete ${title} forever` })).toHaveCount(0)
    })
})
