import { expect, signIn, test } from "./fixtures"

test("workspace and profile changes appear in the audit views", async ({ page, probeUser }) => {
    const owner = probeUser("USER", "auditflow")
    await signIn(page, owner)

    await page.goto("/workspace")
    await page.waitForLoadState("networkidle")
    const newName = `Audit studio ${owner.id.slice(0, 6)}`
    await page.getByLabel("Workspace name").fill(newName)
    await page.getByRole("button", { name: "Save" }).first().click()
    await expect(page.getByText("Workspace renamed").first()).toBeVisible()

    await page.getByRole("link", { name: "Open audit log" }).click()
    await expect(page).toHaveURL(/\/workspace\/audit$/)
    await expect(page.getByText(`You renamed the workspace to ${newName}`)).toBeVisible()

    await page.goto("/settings")
    await page.waitForLoadState("networkidle")
    const toggle = page.getByRole("switch", { name: "Private account" })
    await toggle.click()
    await expect(toggle).toHaveAttribute("aria-checked", "true")

    await page.reload()
    await page.waitForLoadState("networkidle")
    const activity = page.getByRole("region", { name: "Today" })
    await expect(activity.getByText("You made your profile private")).toBeVisible()
    await expect(activity.getByText(`You renamed the workspace to ${newName}`)).toBeVisible()
    await expect(activity.getByText("You signed in")).toBeVisible()
})

test("creating and revoking a personal API key appears in recent activity", async ({ page, probeUser }) => {
    await signIn(page, probeUser("USER", "auditkeys"))
    await page.goto("/api-keys")
    await page.getByLabel("Key name").fill("Audit key")
    await page.getByRole("button", { name: "Create key" }).click()
    await page.getByRole("button", { name: "Done" }).click()
    await page.getByRole("button", { name: "Revoke Audit key" }).click()
    await page.getByRole("dialog", { name: "Revoke this API key?" }).getByRole("button", { name: "Revoke key" }).click()
    await expect(page.getByText("No keys yet.")).toBeVisible()

    await page.goto("/settings")
    await page.waitForLoadState("networkidle")
    const activity = page.getByRole("region", { name: "Today" })
    await expect(activity.getByText("You created the API key Audit key")).toBeVisible()
    await expect(activity.getByText("You revoked the API key Audit key")).toBeVisible()
})
