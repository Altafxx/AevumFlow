import { createHmac, randomBytes, timingSafeEqual } from "crypto"

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
const STEP_SECONDS = 30
const DIGITS = 6

/** Encodes raw bytes into an unpadded RFC 4648 Base32 string. */
export function encodeBase32(bytes: Uint8Array): string {
    let bits = 0
    let value = 0
    let output = ""
    for (const byte of bytes) {
        value = (value << 8) | byte
        bits += 8
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
            bits -= 5
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
    }
    return output
}

/** Decodes a Base32 string (ignoring whitespace, hyphens, and `=` padding) into raw bytes; throws on invalid characters. */
export function decodeBase32(input: string): Buffer {
    const cleaned = input.toUpperCase().replace(/[\s=-]+/g, "")
    let bits = 0
    let value = 0
    const bytes: number[] = []
    for (const ch of cleaned) {
        const idx = BASE32_ALPHABET.indexOf(ch)
        if (idx === -1) throw new Error("Invalid Base32 character")
        value = (value << 5) | idx
        bits += 5
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff)
            bits -= 8
        }
    }
    return Buffer.from(bytes)
}

/** Generates a cryptographically random Base32-encoded TOTP secret (default 160 bits). */
export function generateTotpSecret(byteLength = 20): string {
    return encodeBase32(randomBytes(byteLength))
}

/** Builds an `otpauth://totp/...` URI compatible with standard 6-digit, 30-second SHA-1 authenticator apps. */
export function buildOtpAuthUri({
    secret,
    accountName,
    issuer = "AevumFlow",
}: {
    secret: string
    accountName: string
    issuer?: string
}): string {
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`
    const params = new URLSearchParams({
        secret,
        issuer,
        algorithm: "SHA1",
        digits: String(DIGITS),
        period: String(STEP_SECONDS),
    })
    return `otpauth://totp/${label}?${params.toString()}`
}

/** Computes the 6-digit RFC 6238 TOTP code for a Base32 secret at the given timestamp. */
export function generateTotpCode(secret: string, timeMs = Date.now()): string {
    const key = decodeBase32(secret)
    const counter = Math.floor(timeMs / 1000 / STEP_SECONDS)
    const buf = Buffer.alloc(8)
    buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
    buf.writeUInt32BE(counter >>> 0, 4)

    const hmac = createHmac("sha1", key).update(buf).digest()
    const offset = hmac[hmac.length - 1] & 0x0f
    const binary =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)

    return String(binary % 10 ** DIGITS).padStart(DIGITS, "0")
}

/** Verifies a 6-digit TOTP code in constant time across `±window` 30-second steps around `timeMs`. */
export function verifyTotpCode(secret: string, code: string, window = 1, timeMs = Date.now()): boolean {
    const normalized = code.replace(/\s+/g, "")
    if (!/^\d{6}$/.test(normalized)) return false
    const provided = Buffer.from(normalized)

    for (let offset = -window; offset <= window; offset++) {
        const expected = Buffer.from(generateTotpCode(secret, timeMs + offset * STEP_SECONDS * 1000))
        if (provided.length === expected.length && timingSafeEqual(provided, expected)) {
            return true
        }
    }
    return false
}
