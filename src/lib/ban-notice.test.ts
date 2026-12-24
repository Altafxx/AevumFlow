import { describe, expect, it } from "vitest"
import { banNoticeMessage, canNotify, formatBanEnd, unbanNoticeMessage } from "@/lib/ban-notice"

describe("ban notice emails", () => {
    it("words a permanent ban without an end time or reason", () => {
        const message = banNoticeMessage({ reason: null, expiresAt: null })
        expect(message.subject).toBe("Your AevumFlow account is banned")
        expect(message.text).toContain("can't sign in")
        expect(message.text).not.toContain("Reason:")
        expect(message.text).not.toContain("Ends ")
    })

    it("puts a suspension's fixed end time, in UTC, on the expiry timeline and gives the reason", () => {
        const end = new Date("2026-12-26T04:00:00Z")
        const message = banNoticeMessage({ reason: "Spam", expiresAt: end })
        expect(formatBanEnd(end)).toMatch(/^Dec 26, 2026,? (at )?4:00\sAM UTC$/)
        expect(message.subject).toBe("Your AevumFlow account is suspended")
        expect(message.text).toContain(`Ends ${formatBanEnd(end)}.`)
        expect(message.text).toContain("Reason: Spam")
        expect(message.html).toContain(`Ends ${formatBanEnd(end)}`)
    })

    it("links an unbanned user back to sign in", () => {
        const message = unbanNoticeMessage()
        expect(message.subject).toBe("Your AevumFlow account is active again")
        expect(message.text).toMatch(/Sign in: https?:\/\/\S+\/login/)
        expect(message.text).toContain("Forgot password")
    })

    it("only notifies verified addresses", () => {
        expect(canNotify({ email: "a@example.test", emailVerified: new Date() })).toBe(true)
        expect(canNotify({ email: "a@example.test", emailVerified: null })).toBe(false)
        expect(canNotify({ email: null, emailVerified: new Date() })).toBe(false)
    })
})
