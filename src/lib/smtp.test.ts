import { describe, expect, it, vi } from "vitest"
import { formatMailbox, mailErrorMessage, parseSmtpSettings, splitMailbox } from "./smtp"

vi.mock("@/lib/db-client", () => ({ db: {} }))

const BASE = {
    host: " smtp.example.com ",
    port: 587,
    secure: false,
    user: "",
    pass: "",
    fromName: "",
    from: "noreply@example.com",
    rejectUnauthorized: true,
}

describe("mailbox helpers", () => {
    it("splits a display name from an address", () => {
        expect(splitMailbox("AevumFlow <noreply@example.com>")).toEqual({ name: "AevumFlow", address: "noreply@example.com" })
        expect(splitMailbox('"Team \\"Flow\\"" <a@b.co>')).toEqual({ name: 'Team "Flow"', address: "a@b.co" })
        expect(splitMailbox(" plain@example.com ")).toEqual({ name: "", address: "plain@example.com" })
    })

    it("formats a mailbox with or without a name", () => {
        expect(formatMailbox("AevumFlow", "a@b.co")).toBe("AevumFlow <a@b.co>")
        expect(formatMailbox("", "a@b.co")).toBe("a@b.co")
    })
})

describe("parseSmtpSettings", () => {
    it("keeps the email name separate from the From address", () => {
        const parsed = parseSmtpSettings({ ...BASE, fromName: "  Aevum   Flow ", from: "NoReply@Example.com" })
        expect(parsed).toEqual({
            ok: true,
            settings: {
                host: "smtp.example.com",
                port: 587,
                secure: false,
                user: undefined,
                pass: undefined,
                fromName: "Aevum Flow",
                fromAddress: "noreply@example.com",
                from: "Aevum Flow <noreply@example.com>",
                rejectUnauthorized: true,
            },
        })
    })

    it("takes the name from a wrapped From when no name is given", () => {
        const parsed = parseSmtpSettings({ ...BASE, from: "Ops <ops@example.com>" })
        expect(parsed.ok && parsed.settings.fromName).toBe("Ops")
        expect(parsed.ok && parsed.settings.fromAddress).toBe("ops@example.com")
    })

    it("falls back to the SMTP user as the From address", () => {
        const parsed = parseSmtpSettings({ ...BASE, from: "", user: "me@example.com", pass: "secret" })
        expect(parsed.ok && parsed.settings.fromAddress).toBe("me@example.com")
        expect(parsed.ok && parsed.settings.pass).toBe("secret")
    })

    it("drops the password when there is no user", () => {
        const parsed = parseSmtpSettings({ ...BASE, pass: "orphan" })
        expect(parsed.ok && parsed.settings.pass).toBeUndefined()
    })

    it("rejects a missing host, a bad address, unsafe names and bad ports", () => {
        expect(parseSmtpSettings({ ...BASE, host: "  " })).toEqual({ ok: false, error: "Set the SMTP host and a valid From address." })
        expect(parseSmtpSettings({ ...BASE, from: "not-an-email" })).toEqual({ ok: false, error: "Set the SMTP host and a valid From address." })
        expect(parseSmtpSettings({ ...BASE, fromName: "a".repeat(81) })).toEqual({ ok: false, error: "Email name must be 80 characters or fewer." })
        expect(parseSmtpSettings({ ...BASE, fromName: 'Evil "quote"' })).toEqual({ ok: false, error: "Email name cannot include quotes or angle brackets." })
        expect(parseSmtpSettings({ ...BASE, fromName: "x <y>" })).toEqual({ ok: false, error: "Email name cannot include quotes or angle brackets." })
        for (const port of [0, 65536, 25.5, Number.NaN]) {
            expect(parseSmtpSettings({ ...BASE, port })).toEqual({ ok: false, error: "SMTP port must be a number from 1 to 65535." })
        }
    })
})

describe("mailErrorMessage", () => {
    it("redacts the SMTP password and caps the length", () => {
        expect(mailErrorMessage(new Error("auth failed for hunter2 (hunter2)"), "hunter2")).toBe("auth failed for ****** (******)")
        expect(mailErrorMessage(new Error("x".repeat(400))).length).toBe(300)
        expect(mailErrorMessage("not an error")).toBe("Could not send the email.")
    })
})
