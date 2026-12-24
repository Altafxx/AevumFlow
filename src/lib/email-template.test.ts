import { describe, expect, it } from "vitest"
import { escapeHtml, renderEmail } from "./email-template"

describe("renderEmail", () => {
    const base = {
        preheader: "Preview line",
        heading: "Your sign-in code",
        paragraphs: [["Hello ", { strong: "<Team & Co>" }, "."]],
        reason: "Because you asked.",
    }

    it("keeps codes unspaced in both parts and shows the expiry timeline", () => {
        const { html, text } = renderEmail({ ...base, code: "042917", expires: "Expires in 10 minutes" })
        expect(text).toMatch(/\b042917\b/)
        expect(html).toContain(">042917<")
        expect(html).toContain("Expires in 10 minutes")
        expect(text).toContain("Expires in 10 minutes.")
    })

    it("prints the action URL in the text part and as an HTML fallback", () => {
        const url = "https://vod.example/reset-password?token=abc&x=1"
        const { html, text } = renderEmail({ ...base, action: { label: "Choose new password", url } })
        expect(text).toContain(`Choose new password: ${url}`)
        expect(html.match(new RegExp(escapeHtml(url).replace(/[?&]/g, "\\$&"), "g"))?.length).toBeGreaterThanOrEqual(3)
    })

    it("escapes user-provided text and omits the timeline when nothing expires", () => {
        const { html, text } = renderEmail(base)
        expect(html).toContain("&lt;Team &amp; Co&gt;")
        expect(html).not.toContain("<Team")
        expect(text).toContain("Hello <Team & Co>.")
        expect(html).not.toContain("Expires in")
    })
})
