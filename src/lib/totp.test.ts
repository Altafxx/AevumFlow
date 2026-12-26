import { describe, expect, it } from "vitest"
import { buildOtpAuthUri, decodeBase32, encodeBase32, generateTotpCode, generateTotpSecret, verifyTotpCode } from "./totp"

describe("totp", () => {
    it("round-trips Base32 encoding", () => {
        const raw = Buffer.from("12345678901234567890", "ascii")
        const encoded = encodeBase32(raw)
        expect(encoded).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
        expect(decodeBase32(encoded).toString("ascii")).toBe("12345678901234567890")
    })

    it("generates RFC 6238 SHA1 test vector codes and verifies within window", () => {
        // RFC 6238 SHA1 test secret: "12345678901234567890"
        const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        const timeMs = 59 * 1000
        const code = generateTotpCode(secret, timeMs)
        expect(code).toBe("287082")
        expect(verifyTotpCode(secret, code, 1, timeMs)).toBe(true)
        // Adjacent 30s step should pass with window=1
        expect(verifyTotpCode(secret, code, 1, timeMs + 30_000)).toBe(true)
        // Outside window should fail
        expect(verifyTotpCode(secret, code, 1, timeMs + 90_000)).toBe(false)
        expect(verifyTotpCode(secret, "000000", 1, timeMs)).toBe(false)
    })

    it("builds a valid otpauth URI", () => {
        const secret = generateTotpSecret()
        const uri = buildOtpAuthUri({ secret, accountName: "alex@example.com", issuer: "AevumFlow" })
        expect(uri).toContain("otpauth://totp/AevumFlow:alex%40example.com?")
        expect(uri).toContain(`secret=${secret}`)
        expect(uri).toContain("issuer=AevumFlow")
    })
})
