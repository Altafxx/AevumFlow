import { vi } from "vitest"

// Tests must never reach a real mail server, whatever the shell or .env holds.
for (const name of Object.keys(process.env)) {
    if (name.startsWith("SMTP_")) delete process.env[name]
}
process.env.NEXTAUTH_SECRET = "test-secret-not-used-outside-tests"
process.env.NEXTAUTH_URL = "http://localhost:3000"

vi.mock("nodemailer", () => {
    const createTransport = () => ({
        sendMail: async () => ({ messageId: "test" }),
        close: () => undefined,
    })
    return { default: { createTransport }, createTransport }
})
