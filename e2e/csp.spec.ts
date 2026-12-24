import { expect, signIn, test } from "./fixtures"
import type { Page } from "@playwright/test"

/** Records every Content-Security-Policy violation the page reports, before any page script runs. */
async function recordViolations(page: Page) {
    await page.addInitScript(() => {
        const win = window as unknown as { __cspViolations: string[] }
        win.__cspViolations = []
        document.addEventListener("securitypolicyviolation", (event) => {
            win.__cspViolations.push(`${event.violatedDirective} ${event.blockedURI || "inline"}`)
        })
    })
}

async function violationsAfterVisiting(page: Page, paths: string[]) {
    const found: Record<string, string[]> = {}
    for (const path of paths) {
        await page.goto(path)
        await page.waitForLoadState("networkidle")
        found[path] = await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations)
    }
    return found
}

test("public pages raise no Content-Security-Policy violations", async ({ page }) => {
    await recordViolations(page)
    const found = await violationsAfterVisiting(page, ["/", "/explore", "/login", "/docs"])
    expect(Object.values(found).flat()).toEqual([])
})

test("signed-in pages raise no Content-Security-Policy violations", async ({ page, probeUser }) => {
    await recordViolations(page)
    await signIn(page, probeUser("USER", "csp"))
    const found = await violationsAfterVisiting(page, ["/home", "/upload", "/settings", "/workspace/content", "/folders"])
    expect(Object.values(found).flat()).toEqual([])
})
