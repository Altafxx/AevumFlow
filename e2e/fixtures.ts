import { test as base, expect, type Page } from "@playwright/test"
import { createProbeUser, deleteProbeUsers, type ProbeRole, type ProbeUser } from "./support/probe-users"

type Fixtures = {
    /** Creates throwaway accounts for this test; all of them are deleted when the test ends. */
    probeUser: (role?: ProbeRole, label?: string) => ProbeUser
}

export const test = base.extend<Fixtures>({
    probeUser: async ({}, use) => {
        const created: ProbeUser[] = []
        await use((role, label) => {
            const user = createProbeUser(role, label)
            created.push(user)
            return user
        })
        deleteProbeUsers(created.map((user) => user.id))
    },
})

/** Signs in through the login form and waits until the app leaves `/login`. */
export async function signIn(page: Page, user: ProbeUser) {
    const hydrated = page.waitForResponse((response) => response.url().includes("/api/auth/session"))
    await page.goto("/login")
    await hydrated
    await page.getByLabel("Email or username").fill(user.username)
    await page.getByLabel("Password").fill(user.password)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page).not.toHaveURL(/\/login/)
}

/**
 * Asserts that a device whose session was revoked (or whose account was banned) is signed out.
 * The stale cookie is only cleared when the page's session request fails, so wait for that request
 * before checking that the sign-in form is reachable again.
 */
export async function expectSignedOut(page: Page) {
    const sessionChecked = page.waitForResponse((response) => response.url().includes("/api/auth/session"))
    await page.goto("/home")
    await sessionChecked
    await expect(page).not.toHaveURL(/\/home/)
    await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0)
    await page.goto("/login")
    await expect(page.getByLabel("Email or username")).toBeVisible()
}

export { expect }
