import { describe, expect, it } from "vitest"
import { communicationsErrorKey, credentialsErrorKey, STEPS, toSmtpInput } from "@/components/setup/setup-helpers"

describe("toSmtpInput", () => {
    it("parses the port and keeps every other field as entered", () => {
        expect(
            toSmtpInput({
                host: "smtp.example.com",
                port: "587",
                secure: false,
                user: "mailer",
                password: "pw",
                fromName: "AevumFlow",
                from: "noreply@example.com",
                rejectUnauthorized: true,
            }),
        ).toEqual({
            host: "smtp.example.com",
            port: 587,
            secure: false,
            user: "mailer",
            password: "pw",
            fromName: "AevumFlow",
            from: "noreply@example.com",
            rejectUnauthorized: true,
        })
    })
})

describe("STEPS", () => {
    it("lists credentials, communications, and personalize in order", () => {
        expect(STEPS.map((step) => step.title)).toEqual([
            "auth.setup.steps.credentials.title",
            "auth.setup.steps.communications.title",
            "auth.setup.steps.personalize.title",
        ])
    })
})

describe("credentialsErrorKey", () => {
    it("rejects a blank or @-less email", () => {
        expect(credentialsErrorKey("  ", "password1", "password1")).toBe("auth.setup.invalidEmail")
        expect(credentialsErrorKey("admin.example.com", "password1", "password1")).toBe("auth.setup.invalidEmail")
    })

    it("rejects passwords shorter than 8 characters before checking the confirmation", () => {
        expect(credentialsErrorKey("admin@example.com", "short", "other")).toBe("auth.setup.passwordShort")
    })

    it("rejects a mismatched confirmation", () => {
        expect(credentialsErrorKey("admin@example.com", "password1", "password2")).toBe("auth.setup.passwordMismatch")
    })

    it("accepts a valid email with matching 8+ character passwords", () => {
        expect(credentialsErrorKey(" Admin@Example.com ", "password1", "password1")).toBeNull()
    })
})

describe("communicationsErrorKey", () => {
    it("requires a host and From address", () => {
        expect(communicationsErrorKey(" ", "noreply@example.com", "587")).toBe("auth.setup.smtpRequired")
        expect(communicationsErrorKey("smtp.example.com", "", "587")).toBe("auth.setup.smtpRequired")
    })

    it("requires an integer port from 1 to 65535", () => {
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "0")).toBe("auth.setup.smtpPort")
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "65536")).toBe("auth.setup.smtpPort")
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "58.7")).toBe("auth.setup.smtpPort")
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "abc")).toBe("auth.setup.smtpPort")
    })

    it("accepts a valid host, From, and port", () => {
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "587")).toBeNull()
        expect(communicationsErrorKey("smtp.example.com", "noreply@example.com", "65535")).toBeNull()
    })
})
