import { describe, expect, it } from "vitest"
import { COOKIE_NOTICE_SEEN, COOKIE_NOTICE_STORAGE_KEY } from "./cookie-notice"

describe("cookie notice storage", () => {
    it("uses a stable localStorage key and seen value", () => {
        expect(COOKIE_NOTICE_STORAGE_KEY).toBe("aevumflow_cookie_notice")
        expect(COOKIE_NOTICE_SEEN).toBe("seen")
    })
})
